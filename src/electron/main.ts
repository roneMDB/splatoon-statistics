/**
 * Processus principal : ouvre la fenetre et cable les canaux IPC.
 *
 * Ce fichier ne contient aucune logique metier — elle vit dans
 * `sessionFetchHandler.ts` et `sessionList.ts`, qui n'importent pas `electron`
 * et restent donc testables hors-ligne. Ici, seulement du cablage.
 */

import { app, BrowserWindow, clipboard, dialog, ipcMain, Notification, shell } from "electron";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { DEFAULT_OUT_DIR, DEFAULT_PLANCHE_DIR, DEFAULT_USER } from "../config.ts";
import {
  chargeLesReglages,
  cheminDesReglages,
  DESCRIPTION_DES_SEUILS,
  enregistreLesReglages,
  REGLAGES,
  REGLAGES_PAR_DEFAUT,
} from "../reglages.ts";
import { completeSession, previewSession, saveSession } from "./sessionFetchHandler.ts";
import {
  deleteSession,
  listSessions,
  readSession,
  precedenteDuMemeType,
  summarizeSessionFile,
  updateSessionMeta,
} from "../sessionList.ts";
import { armesConnues } from "../armes.fr.ts";
import { estUnLieu } from "../bilanDesMaps.ts";
import { creeLesNotesDesMaps } from "../notesDesMaps.ts";
import { chargeLesImagesDeLaMap, chargeLesMaps } from "../maps.ts";
import { toBattleRows } from "../battleRows.ts";
import { toBattleDetail } from "../battleDetail.ts";
import { criteresDesArmes } from "../notePerf.ts";
import { cheminDuNavigateur, estUneUrlStatink, saitOuvrirUnLien } from "../lienExterne.ts";
import { saitOuvrirExplorer } from "../revelePlanche.ts";
import { parseSessionType, SESSION_TYPES, TYPES_AVEC_EQUIPES } from "../sessionMeta.ts";
import { fetchBattle, fetchBattlePage, fetchSalmon } from "../statink/client.ts";
import { KNOWN_LOBBIES } from "../statink/url.ts";
import { avecLesEquipes, type Equipes } from "../store.ts";
import { tourneSousWsl, versCheminWindows } from "../wsl.ts";
import {
  IPC,
  type BuildPlancheInput,
  type BuildReportInput,
  type EcranDesReglages,
  type FetchSessionFormInput,
  type ReadBattleInput,
} from "./ipcChannels.ts";
import {
  construisLeCompteRendu,
  estUneSection,
  LIBELLES_SECTIONS,
  SECTIONS,
  type SectionCompteRendu,
} from "../report/index.ts";
import { cheminDePlanche, fabriqueLaPlancheAvecReprise } from "./plancheHandler.ts";
import { outilsDePlanche } from "./planchePhotographe.ts";
import { chargeLesImagesDesArmes, chargeLHabillage } from "../report/pictos.ts";
import { MOTIF_SCOTCH } from "../report/texture.ts";
import { creeLaSauvegarde, destinationDeSauvegarde } from "../sauvegarde.ts";
import { creeLaVeille } from "./veilleHandler.ts";
import { creeLeGestionnaireDHistorique } from "./historiqueHandler.ts";
import type { StatinkBattle } from "../statink/types.ts";
import { ouvreLHistorique, PAUSE_ENTRE_SERIES_MS, type FiltreDeLHistorique } from "../historique.ts";
import { creeLeGestionnaireDeStatistiques, lisLesFiltres } from "./statistiquesHandler.ts";
import { creeLesAutomatismes } from "./automatismes.ts";
import { litLesHoraires } from "../rotation.ts";
import { enCsv } from "../exportCsv.ts";
import { envoieSurDiscord } from "../discord.ts";
import { cleDuStageSplatnet, libelleDuLobby, libelleDuMode, libelleDuResultat, libelleDuStage } from "../libelles.fr.ts";
import { creeLesFacteurs } from "./facteursHandler.ts";
import { creeLEmulateur } from "./emulateurHandler.ts";
import { demarreObsSiBesoin, messageObs } from "./obsHandler.ts";
import { commandesObs } from "../obs.ts";
import type { AlerteDeVeille, PartieDuPilote, StatutDeVeille } from "../veille.ts";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Sous WSL, on rend par SwiftShader plutot que par le GPU de l'hote.
 *
 * La fabrication d'une planche photographie un document dans une fenetre hors
 * ecran, et cette capture passe par le processus GPU de Chromium. Sous WSLg,
 * ce processus ne survit pas : la premiere capture d'une session WSL reussit,
 * les suivantes echouent toutes sur `UnknownVizError`, et l'application finit
 * par ne plus demarrer du tout - le preload n'est plus charge, et la fenetre
 * s'ouvre sur « Demarrage impossible ».
 *
 * Releve fait sur la machine de developpement, avant le passage aux deux
 * colonnes : une planche de 21 manches, alors rendue en une seule colonne
 * (1080 x 6947 px), donnait 0 capture sur 3 sans ce drapeau, 5 sur 5 avec, y
 * compris dans une session WSLg deja degradee ou plus rien ne passait. Les
 * dimensions d'une planche ont change depuis (voir `LARGEUR_PLANCHE` dans
 * `src/report/planche.ts`) ; le taux de reussite mesure, lui, tient toujours.
 *
 * Le raisonnement est celui de `lienExterne.ts` : sous WSL, ce qui devrait
 * marcher echoue en silence, et mieux vaut le prevoir que le decouvrir.
 *
 * **Le drapeau n'est pas pose ici**, et c est delibere : Chromium lit
 * `--use-angle` avant que le code applicatif s'execute. Un `appendSwitch`
 * depuis ce fichier n'est donc pris en compte qu'a moitie, et le poser *en
 * plus* de la ligne de commande fait baisser le taux de reussite au lieu de
 * l'assurer - 5 captures sur 6 en cumulant, 6 sur 6 avec la seule ligne de
 * commande. C'est `src/lanceApp.ts`, le lanceur, qui le pose, et lui seul.
 *
 * Ce commentaire reste ici parce que c'est ici qu'on ira le chercher.
 *
 * Reserve a WSL : c'est la seule plateforme ou le defaut a ete constate et le
 * remede mesure. Le cout est une interface rendue par le processeur, ce qui ne
 * se voit pas sur un formulaire et un tableau.
 */

// Le drapeau `lang` est pose dans `demarrage.ts`, qui charge ce fichier.

const lisLaVersionDuNoyau = (): string | undefined => {
  try {
    return readFileSync("/proc/version", "utf8");
  } catch {
    return undefined;
  }
};

/** Environnement WSL, lu une fois : ni la plateforme ni les variables ne changent en cours de route. */
const environnementWsl = {
  WSL_DISTRO_NAME: process.env["WSL_DISTRO_NAME"],
  WSL_INTEROP: process.env["WSL_INTEROP"],
};

const sousWslActif = tourneSousWsl(process.platform, environnementWsl, lisLaVersionDuNoyau);

/**
 * Hauteur de la bande de titre dessinee par la fenetre quand `fenetreSansBarres`
 * est actif. Les boutons du systeme (reduire, agrandir, fermer) s'y posent en
 * surimpression : la bande et la surimpression doivent avoir la meme hauteur,
 * d'ou une seule valeur, envoyee a la fenetre par le canal `habillage`.
 */
const HAUTEUR_BANDE = 46;

function createWindow(): BrowserWindow {
  const sansBarres = REGLAGES.fenetreSansBarres;
  const window = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 720,
    title: "Splatoon Statistics",
    icon: join(here, "renderer", "icone.png"),
    backgroundColor: "#0e0f18",
    // Sans barre de titre, on garde les boutons du systeme en surimpression :
    // les redessiner nous-memes perdrait le comportement natif (accrochage
    // aux bords sous Windows, double clic pour agrandir).
    ...(sansBarres
      ? {
          titleBarStyle: "hidden" as const,
          titleBarOverlay: { color: "#0e0f18", symbolColor: "#eaff3d", height: HAUTEUR_BANDE },
        }
      : {}),
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // La barre de menu (Fichier, Edition...) n'offre rien que la page n'ait deja.
  // On la retire quand on retire la barre de titre, pas avant : ses raccourcis
  // (recharger, outils de developpement) restent utiles a qui les connait.
  if (sansBarres) window.removeMenu();

  // Le rendu n'est pas transpile : il est copie tel quel a cote du build.
  void window.loadFile(join(here, "renderer", "index.html"));
  return window;
}

/** Notes de strategie par map, a cote de l'historique. */
const CHEMIN_DES_NOTES = join(app.getPath("userData"), "notes-maps.json");
const notesDesMaps = creeLesNotesDesMaps(CHEMIN_DES_NOTES);

/**
 * Sauvegarde vers Google Drive (voir `src/sauvegarde.ts`). Chaque canal qui
 * ecrit sur disque la demande une fois l'ecriture faite ; la suppression d'une
 * session ne la demande pas : la sauvegarde ne supprime jamais rien.
 *
 * Reglages lus au demarrage, comme les autres : changer de dossier s'applique
 * au prochain lancement.
 */
const sauvegarde = creeLaSauvegarde({
  automatique: REGLAGES.sauvegarde.automatique,
  destination: destinationDeSauvegarde(REGLAGES.sauvegarde.dossier, homedir()),
  cheminReglages: cheminDesReglages(),
  dossierSessions: DEFAULT_OUT_DIR,
  cheminNotes: CHEMIN_DES_NOTES,
  // `historique` est declare plus bas : il n'est appele qu'a la copie.
  exporteLHistorique: (chemin) => historique.exporte(chemin),
});

/** Rend le resultat de `ecriture` tel quel, apres avoir demande une sauvegarde. */
async function puisSauvegarde<T>(ecriture: Promise<T>): Promise<T> {
  const resultat = await ecriture;
  sauvegarde.demande();
  return resultat;
}

ipcMain.handle(IPC.listSessions, () => listSessions());

ipcMain.handle(IPC.habillage, async () => ({
  ...(await chargeLHabillage()),
  motif: MOTIF_SCOTCH,
  sansBarres: REGLAGES.fenetreSansBarres,
  hauteurBande: HAUTEUR_BANDE,
}));

ipcMain.handle(IPC.choices, () => ({
  lobbies: KNOWN_LOBBIES.map((cle) => ({ cle, libelle: libelleDuLobby(cle) })),
  sessionTypes: SESSION_TYPES,
  typesAvecEquipes: TYPES_AVEC_EQUIPES,
  defaultUser: DEFAULT_USER,
  reportSections: SECTIONS.map((cle) => ({
    cle,
    libelle: LIBELLES_SECTIONS[cle],
    coche: REGLAGES.sectionsParDefaut.includes(cle),
  })),
  enteteParDefaut: REGLAGES.enteteParDefaut,
}));

ipcMain.handle(
  IPC.previewSession,
  async (event, input: FetchSessionFormInput) =>
    previewSession(input, {
      // La progression ne part qu'a la fenetre qui a demande l'apercu.
      onProgress: (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send(IPC.fetchProgress, progress);
        }
      },
    }),
);

ipcMain.handle(IPC.saveSession, (_event, previewId: string, exclues: string[] = []) =>
  puisSauvegarde(saveSession(previewId, {}, exclues)),
);

ipcMain.handle(IPC.completeSession, (event, path: string) =>
  puisSauvegarde(
    completeSession(path, {
      onProgress: (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send(IPC.fetchProgress, progress);
        }
      },
    }),
  ),
);

ipcMain.handle(IPC.readSession, async (_event, path: string) => {
  const file = await readSession(path);
  return { summary: summarizeSessionFile(file, path), rows: toBattleRows(file.battles) };
});

ipcMain.handle(
  IPC.updateSession,
  (
    _event,
    input: {
      path: string;
      name?: string;
      type?: string;
      objectif?: string;
      ressenti?: string;
      nomEquipe?: string;
      nomEquipeAdverse?: string;
    },
  ) =>
    puisSauvegarde(
      updateSessionMeta(input.path, {
        name: input.name,
        type: parseSessionType(input.type),
        objectif: input.objectif,
        ressenti: input.ressenti,
        nomEquipe: input.nomEquipe,
        nomEquipeAdverse: input.nomEquipeAdverse,
      }),
    ),
);

ipcMain.handle(IPC.deleteSession, (_event, path: string) => deleteSession(path));

/** Facteurs d'arme de la note de performance, lus sur Splatelo et gardes un jour. */
const facteursDesArmes = creeLesFacteurs({ chemin: join(app.getPath("userData"), "facteurs-splatelo.json") });

ipcMain.handle(IPC.readBattle, async (_event, input: ReadBattleInput) => {
  // readSession refuse tout chemin hors du dossier des sessions.
  const file = await readSession(input.path);
  const battle = file.battles.find((manche) => manche.uuid === input.uuid);
  if (battle === undefined) {
    throw new Error("Cette manche ne figure pas dans la session.");
  }
  return toBattleDetail(battle, await facteursDesArmes.lis());
});

/**
 * Historique des parties envoyees (voir `src/historique.ts`) : une base SQLite
 * dans le dossier de donnees de l'application, nourrie par la veille et par
 * les derniers matchs du compte relus sur stat.ink. Ouverte au premier besoin.
 */
const historique = creeLeGestionnaireDHistorique({
  ouvre: () => ouvreLHistorique(join(app.getPath("userData"), "historique.sqlite")),
  utilisateur: () => DEFAULT_USER,
  litUnePage: (utilisateur, page) => fetchBattlePage({ user: utilisateur, page }),
  litLesJobs: (utilisateur) => fetchSalmon(utilisateur),
  litLeMatch: (id) => fetchBattle(id),
  onMatchRecu: (match) => void surveilleLaFatigue(match),
  onChange: () => {
    sauvegarde.demande();
    for (const fenetre of BrowserWindow.getAllWindows()) {
      if (!fenetre.webContents.isDestroyed()) fenetre.webContents.send(IPC.historiqueProgress);
    }
  },
});

/** Le filtre recu de la fenetre, champ par champ : ce qui n'est pas reconnu est ignore. */
function filtreValide(brut: unknown): FiltreDeLHistorique {
  if (brut === null || typeof brut !== "object") return {};
  const { regle, resultat, echecs, jour } = brut as Record<string, unknown>;
  return {
    ...(typeof regle === "string" && /^[a-z_]{1,30}$/.test(regle) ? { regle } : {}),
    ...(resultat === "victoire" || resultat === "defaite" ? { resultat } : {}),
    ...(echecs === true ? { echecs } : {}),
    ...(typeof jour === "string" && /^\d{4}-\d{2}-\d{2}$/.test(jour) ? { jour } : {}),
  };
}

ipcMain.handle(IPC.historiqueListe, (_event, limite: unknown, filtre: unknown) =>
  historique.liste(
    typeof limite === "number" ? Math.min(Math.max(Math.trunc(limite), 1), 1000) : 50,
    filtreValide(filtre),
  ),
);

ipcMain.handle(IPC.historiqueImporteTout, () => historique.importeTout());

/** L'historique en CSV, dans les Documents par defaut. */
ipcMain.handle(IPC.historiqueExporteCsv, async (event) => {
  const fenetre = BrowserWindow.fromWebContents(event.sender);
  const options = {
    title: "Exporter l'historique",
    defaultPath: join(app.getPath("documents"), `historique-splatoon-${new Date().toISOString().slice(0, 10)}.csv`),
    filters: [{ name: "CSV", extensions: ["csv"] }],
  };
  const choix = fenetre === null ? await dialog.showSaveDialog(options) : await dialog.showSaveDialog(fenetre, options);
  if (choix.canceled || choix.filePath === undefined) return undefined;
  await writeFile(choix.filePath, enCsv(historique.base().toutes()), "utf8");
  return choix.filePath;
});

/**
 * Statistiques (voir `src/statistiques.ts`) : calculees sur la base, avec la
 * rotation de splatoon3.ink et les comptes du club, gardes 10 minutes.
 */
const statistiques = creeLeGestionnaireDeStatistiques({
  base: () => historique.base(),
  sessions: async () => (await listSessions()).sessions,
  objectifsParArme: REGLAGES.objectifsParArme,
  comptesDuClub: REGLAGES.club.comptes,
  facteurs: () => facteursDesArmes.lis(),
  litLesHoraires: () => litLesHoraires(),
  litLesDerniers: (compte) => fetchBattlePage({ user: compte, page: 1 }),
});

ipcMain.handle(IPC.statistiques, (_event, filtres: unknown) => statistiques.ecran(lisLesFiltres(filtres)));

ipcMain.handle(IPC.statistiquesNote, (_event, filtres: unknown) => statistiques.note(lisLesFiltres(filtres)));

ipcMain.handle(IPC.statistiquesSerie, () => statistiques.serie());

ipcMain.handle(IPC.statistiquesRotation, () => statistiques.rotation());

ipcMain.handle(IPC.statistiquesClub, (_event, force: unknown) => statistiques.duClub(force === true));

/**
 * Compte rendu et derniere planche sur le webhook Discord des reglages. Le
 * texte vient de la fenetre : c'est celui qu'elle affiche, saisies comprises.
 */
ipcMain.handle(IPC.discordEnvoie, async (_event, input: unknown) => {
  const webhook = REGLAGES.discord.webhook;
  if (webhook === "") throw new Error("Aucun webhook Discord dans les réglages.");
  const { texte, planche } = (input ?? {}) as { texte?: unknown; planche?: unknown };
  const images =
    planche === true
      ? await Promise.all(
          imagesDeLaDernierePlanche.map(async (chemin) => ({
            nom: chemin.split(/[\\/]/).pop() ?? "planche.png",
            contenu: await readFile(chemin),
          })),
        )
      : [];
  if (planche === true && images.length === 0) throw new Error("Aucune planche fabriquée depuis l'ouverture.");
  return envoieSurDiscord({ webhook, ...(typeof texte === "string" ? { texte } : {}), images });
});

ipcMain.handle(IPC.historiqueSynchronise, (_event, force: unknown) => historique.synchronise(force === true));

/**
 * Une partie envoyee n'est encore dans aucune session : on prend son match
 * dans l'historique, ou on le lit sur stat.ink par l'identifiant de sa page
 * (puis il y est garde). On n'interroge que l'API des matchs.
 */
ipcMain.handle(IPC.readStatinkBattle, async (_event, url: unknown) => {
  if (typeof url !== "string") throw new Error("Cette adresse n'est pas celle d'un match stat.ink.");
  const [match, facteurs] = await Promise.all([historique.match(url), facteursDesArmes.lis()]);
  return toBattleDetail(match, facteurs);
});

ipcMain.handle(IPC.criteresDesArmes, async (_event, metsAJour: unknown) => {
  const facteurs = await (metsAJour === true ? facteursDesArmes.metsAJour() : facteursDesArmes.lis());
  if (facteurs === undefined) return undefined;
  const mesArmes = historique.base().toutes().map((partie) => partie.arme);
  const lusLe = facteursDesArmes.derniereLecture();
  return {
    ...criteresDesArmes(facteurs, mesArmes.filter((arme) => arme !== undefined)),
    ...(lusLe !== undefined ? { lusLe } : {}),
  };
});

ipcMain.handle(IPC.imagesDesArmes, () => chargeLesImagesDesArmes());

ipcMain.handle(IPC.listeDesMaps, () => chargeLesMaps());

ipcMain.handle(IPC.imagesDeLaMap, (_event, cle: unknown) => chargeLesImagesDeLaMap(String(cle)));

ipcMain.handle(IPC.bilanDesMaps, (_event, lieu: unknown) => statistiques.maps(estUnLieu(lieu) ? lieu : "tout"));

ipcMain.handle(IPC.notesDesMaps, () => notesDesMaps.lis());

ipcMain.handle(IPC.enregistreNoteDeMap, (_event, note: unknown) => puisSauvegarde(notesDesMaps.enregistre(note)));

/**
 * Les sections viennent de la fenetre : on les valide avant de lire quoi que
 * ce soit, comme `parseSessionType` le fait pour le type de session. Partage
 * par le compte rendu et l'en-tete de planche, qui recoivent les memes cases.
 */
function sectionsValidees(sections: string[] | undefined): SectionCompteRendu[] {
  const inconnue = (sections ?? []).find((section) => !estUneSection(section));
  if (inconnue !== undefined) {
    throw new Error(`Section de compte rendu inconnue : "${inconnue}"`);
  }
  return (sections ?? []).filter(estUneSection);
}

/** Les noms d'equipe saisis, seuls champs de l'entree qui les concernent. */
function equipesDe(input: { nomEquipe?: string; nomEquipeAdverse?: string }): Equipes {
  return {
    ...(input.nomEquipe !== undefined ? { nomEquipe: input.nomEquipe } : {}),
    ...(input.nomEquipeAdverse !== undefined ? { nomEquipeAdverse: input.nomEquipeAdverse } : {}),
  };
}

ipcMain.handle(IPC.buildReport, async (_event, input: BuildReportInput) => {
  const sections = sectionsValidees(input.sections);

  // readSession refuse tout chemin hors du dossier des sessions.
  const file = avecLesEquipes(await readSession(input.path), equipesDe(input));
  // La section « progression » compare a la session precedente du meme type.
  const precedente = sections.includes("progression")
    ? precedenteDuMemeType((await listSessions()).sessions, input.path)
    : undefined;
  return construisLeCompteRendu(file, {
    sections,
    ...(precedente !== undefined ? { precedente: await readSession(precedente.path) } : {}),
    ...(input.objectif !== undefined ? { objectif: input.objectif } : {}),
    ...(input.ressenti !== undefined ? { ressenti: input.ressenti } : {}),
  });
});

/**
 * Les images de la derniere planche fabriquee : c'est elle que « Envoyer sur
 * Discord » joint. Gardee ici plutot que recue de la fenetre, pour n'envoyer
 * que des fichiers que l'application vient d'ecrire.
 */
let imagesDeLaDernierePlanche: string[] = [];

ipcMain.handle(IPC.buildPlanche, async (_event, input: BuildPlancheInput) => {
  // `readSession`, appele par les outils, refuse tout chemin hors du dossier
  // des sessions : la garde est la meme que pour `readBattle`.
  //
  // `outilsDePlanche` est passee telle quelle, comme fabrique : chaque
  // reprise a besoin d'une fenetre hors ecran neuve, pas de celle deja
  // detruite par la tentative precedente. Voir `plancheHandler.ts`.
  const entete =
    input.entete === undefined
      ? undefined
      : {
          sections: sectionsValidees(input.entete.sections),
          ...(input.entete.objectif !== undefined ? { objectif: input.entete.objectif } : {}),
          ...(input.entete.ressenti !== undefined ? { ressenti: input.entete.ressenti } : {}),
        };
  const resultat = await fabriqueLaPlancheAvecReprise(
    input.path,
    outilsDePlanche,
    DEFAULT_PLANCHE_DIR,
    { ...(entete === undefined ? {} : { entete }), equipes: equipesDe(input) },
  );
  imagesDeLaDernierePlanche = resultat.images.map((image) => image.chemin);
  if (!sousWslActif) return resultat;

  // Sous WSL, le chemin Linux affiche ne se colle pas dans l'explorateur
  // Windows : on ajoute son equivalent quand la conversion aboutit (voir
  // `versCheminWindows`), sans rien changer a `dossier` lui-meme.
  const dossierWindows = versCheminWindows(resultat.dossier, environnementWsl);
  return dossierWindows === undefined ? resultat : { ...resultat, dossierWindows };
});

/**
 * Revele le PNG d'une planche dans le gestionnaire de fichiers.
 *
 * Le chemin vient de la fenetre : `cheminDePlanche` refuse tout ce qui n'est
 * pas un `.png` du dossier des planches, meme raisonnement que pour les
 * sessions et les manches.
 *
 * Sous WSL, `shell.showItemInFolder` ouvrirait l'explorateur Linux (absent)
 * plutot que celui de Windows : on lance `explorer.exe` nous-memes, apres
 * avoir verifie qu'il est atteignable - comme `openExternal` le fait pour un
 * navigateur. Son code de sortie ne prouve rien, y compris en cas de reussite
 * (mesure sur la machine de developpement : 1 a chaque fois) ; on ne l'attend
 * donc pas et on ne le lit jamais.
 *
 * Quand `explorer.exe` est hors d'atteinte, ou que le chemin Windows ne peut
 * pas se calculer (nom de distribution absent), le chemin est copie dans le
 * presse-papier plutot que de laisser croire a une ouverture - a defaut du
 * chemin Windows, c'est le chemin Linux qui est copie.
 */
ipcMain.handle(IPC.revealPlanche, async (_event, path: unknown) => {
  if (typeof path !== "string") {
    throw new Error("Chemin de planche invalide.");
  }
  const resolu = await cheminDePlanche(path);

  if (!sousWslActif) {
    shell.showItemInFolder(resolu);
    return "ouvert" as const;
  }

  const cheminWindows = versCheminWindows(resolu, environnementWsl);
  const environnementPath = { PATH: process.env["PATH"] };
  if (cheminWindows !== undefined && saitOuvrirExplorer(environnementPath, existsSync)) {
    spawn("explorer.exe", [`/select,${cheminWindows}`], {
      detached: true,
      stdio: "ignore",
    }).unref();
    return "ouvert" as const;
  }

  await clipboard.writeText(cheminWindows ?? resolu);
  return "copie" as const;
});

/**
 * Ouvre un dossier dans le gestionnaire de fichiers. Sous WSL, meme detour
 * par `explorer.exe` et meme repli sur le presse-papier que `revealPlanche`.
 */
async function ouvreLeDossier(dossier: string): Promise<"ouvert" | "copie"> {
  if (!sousWslActif) {
    // `openPath` ne rejette pas : il rend un message, vide en cas de reussite.
    const echec = await shell.openPath(dossier);
    if (echec === "") return "ouvert" as const;
    await clipboard.writeText(dossier);
    return "copie" as const;
  }

  const cheminWindows = versCheminWindows(dossier, environnementWsl);
  const environnementPath = { PATH: process.env["PATH"] };
  if (cheminWindows !== undefined && saitOuvrirExplorer(environnementPath, existsSync)) {
    spawn("explorer.exe", [cheminWindows], { detached: true, stdio: "ignore" }).unref();
    return "ouvert" as const;
  }

  await clipboard.writeText(cheminWindows ?? dossier);
  return "copie" as const;
}

/**
 * Ouvre le dossier des planches, meme sans planche selectionnee.
 *
 * Aucun argument ne vient de la fenetre : le dossier est celui des reglages.
 * Il est cree s'il manque, pour que le bouton ouvre toujours quelque chose
 * avant la premiere planche.
 */
ipcMain.handle(IPC.openPlancheDir, async () => {
  const dossier = resolve(DEFAULT_PLANCHE_DIR);
  await mkdir(dossier, { recursive: true });
  return ouvreLeDossier(dossier);
});

ipcMain.handle(IPC.backupStatus, () => sauvegarde.etat());

ipcMain.handle(IPC.runBackup, async () => {
  await sauvegarde.lanceMaintenant();
  return sauvegarde.etat();
});

/**
 * Pas de `mkdir` ici, a la difference des planches : creer le dossier de
 * Drive a la main donnerait un dossier non synchronise. On attend qu'une
 * sauvegarde l'ait cree.
 */
ipcMain.handle(IPC.openBackupDir, async () => {
  const { destination } = await sauvegarde.etat();
  if (!existsSync(destination)) {
    throw new Error("Aucune sauvegarde pour l'instant : le dossier n'existe pas encore.");
  }
  return ouvreLeDossier(destination);
});

/**
 * Copie un texte fourni par la fenetre.
 *
 * Le presse-papier appartient a l'utilisateur : on borne la taille pour qu'un
 * rendu compromis ne puisse pas y deverser un contenu demesure. Un compte
 * rendu fait quelques milliers de caracteres.
 */
const TAILLE_MAXIMALE_PRESSE_PAPIER = 100_000;

/**
 * Ouvre le lien stat.ink d'une manche, ou le copie a defaut.
 *
 * L'URL vient de la fenetre : elle est verifiee avant d'atteindre le
 * navigateur, sans quoi un rendu compromis ferait ouvrir n'importe quelle
 * adresse - `file://` comprise - sur la machine de l'utilisateur.
 *
 * `shell.openExternal` resout sa promesse meme quand `xdg-open` est absent :
 * le bouton semblerait alors fonctionner sans rien faire. On verifie donc en
 * amont, et on replie sur le presse-papier plutot que de mentir.
 *
 * Un navigateur regle dans les reglages passe avant tout cela : on le lance
 * nous-memes, l'URL en seul argument. Introuvable, il est signale plutot que
 * remplace en silence par celui du systeme.
 */
ipcMain.handle(IPC.openExternal, async (_event, url: unknown) => {
  if (typeof url !== "string" || !estUneUrlStatink(url)) {
    throw new Error("Lien refusé : seules les adresses stat.ink sont ouvertes.");
  }

  const navigateur = cheminDuNavigateur(REGLAGES.navigateur, process.platform);
  if (navigateur !== undefined) {
    if (!existsSync(navigateur)) {
      throw new Error(
        `Navigateur introuvable : ${navigateur}. Corrigez le chemin dans les réglages, ou videz-le pour revenir au navigateur du système.`,
      );
    }
    await new Promise<void>((resolu, rejete) => {
      const processus = spawn(navigateur, [url], { detached: true, stdio: "ignore" });
      processus.once("error", (erreur) =>
        rejete(new Error(`Impossible de lancer ${navigateur} : ${erreur.message}`)),
      );
      processus.once("spawn", () => {
        processus.unref();
        resolu();
      });
    });
    return "ouvert" as const;
  }

  const environnement = {
    PATH: process.env["PATH"],
    BROWSER: process.env["BROWSER"],
  };
  if (!saitOuvrirUnLien(process.platform, environnement, existsSync)) {
    await clipboard.writeText(url);
    return "copie" as const;
  }

  await shell.openExternal(url);
  return "ouvert" as const;
});

ipcMain.handle(IPC.copyToClipboard, async (_event, texte: unknown) => {
  if (typeof texte !== "string" || texte.length > TAILLE_MAXIMALE_PRESSE_PAPIER) {
    throw new Error("Texte a copier invalide.");
  }
  await clipboard.writeText(texte);
});

/**
 * `app.quit()` et non `window.close()` : fermer la seule fenetre laisserait le
 * processus principal en vie sous macOS, ou `window-all-closed` ne quitte pas.
 * Le bouton promet de fermer l'application, il la ferme.
 */
ipcMain.handle(IPC.quitApp, () => {
  app.quit();
});

/** Ce que la notification dit de chaque alerte de la veille. */
const NOTIFICATIONS_DE_VEILLE: Record<AlerteDeVeille, { title: string; body: string }> = {
  "splatnet-inaccessible": {
    title: "Veille s3s bloquée",
    body: "STU n'arrive pas à ouvrir SplatNet3 : la session Nintendo est peut-être perdue. Voir l'application.",
  },
  "jetons-introuvables": {
    title: "Veille s3s : jetons introuvables",
    body: "STU a abandonné. Reconnectez la Nintendo Switch App dans l'émulateur, puis relancez la veille.",
  },
};

/**
 * Previent d'une alerte que la fenetre est peut-etre cachee : notification du
 * systeme, et icone qui clignote dans la barre des taches, qui se voit meme
 * quand Windows ne montre pas la notification.
 */
function previensDeLAlerte(alerte: AlerteDeVeille): void {
  const fenetre = BrowserWindow.getAllWindows()[0];
  if (fenetre !== undefined && !fenetre.isFocused()) fenetre.flashFrame(true);
  if (!Notification.isSupported()) return;
  const notification = new Notification({
    ...NOTIFICATIONS_DE_VEILLE[alerte],
    icon: join(here, "renderer", "icone.png"),
  });
  notification.on("click", () => {
    if (fenetre === undefined || fenetre.isDestroyed()) return;
    if (fenetre.isMinimized()) fenetre.restore();
    fenetre.focus();
  });
  notification.show();
}

/** Une notification du systeme ; la cliquer ramene la fenetre. Sans effet si les notifications sont coupees. */
function notifie(title: string, body: string, auClic?: () => void): void {
  if (!REGLAGES.notifications || !Notification.isSupported()) return;
  const notification = new Notification({ title, body, icon: join(here, "renderer", "icone.png") });
  notification.on("click", () => {
    const fenetre = BrowserWindow.getAllWindows()[0];
    if (fenetre === undefined || fenetre.isDestroyed()) return;
    if (fenetre.isMinimized()) fenetre.restore();
    fenetre.focus();
    auClic?.();
  });
  notification.show();
}

/**
 * Une partie envoyee se signale quand la fenetre n'est pas au premier plan
 * (on joue) ; un envoi rate se signale toujours.
 */
function previensDeLaPartie(partie: PartieDuPilote): void {
  if (partie.statut !== "envoyee" && partie.statut !== "echec") return;
  const fenetre = BrowserWindow.getAllWindows()[0];
  if (partie.statut === "envoyee" && fenetre?.isFocused() === true) return;
  const quoi =
    partie.nature === "job"
      ? "Salmon Run"
      : [
          partie.regle === undefined ? undefined : libelleDuMode(partie.regle),
          partie.stage === undefined ? undefined : libelleDuStage(cleDuStageSplatnet(partie.stage), partie.stage),
        ]
          .filter((morceau) => morceau !== undefined)
          .join(", ");
  if (partie.statut === "echec") {
    notifie("Envoi à stat.ink raté", `${quoi}${partie.message === undefined ? "" : ` : ${partie.message}`}`);
    return;
  }
  const resultat = partie.resultat === undefined ? "Partie envoyée" : libelleDuResultat(partie.resultat);
  notifie(resultat, quoi === "" ? "Envoyée sur stat.ink" : `${quoi} — envoyée sur stat.ink`);
}

/** Deux decimales, a la francaise. */
const enNote = (note: number) => note.toFixed(2).replace(".", ",");

/** Debut de la derniere serie qui a declenche l'alerte de fatigue : une seule notification par serie. */
let serieAlertee: string | undefined;

/**
 * Apres chaque match de la veille, regarde si la serie en cours tourne mal
 * (voir `src/serie.ts`). Le rattrapage d'une veille relancee signale aussi
 * d'anciens matchs : ils sont ecartes sans rien calculer.
 */
async function surveilleLaFatigue(match: StatinkBattle): Promise<void> {
  const fin = match.end_at?.time ?? match.start_at?.time;
  if (fin === undefined || Date.now() - fin * 1000 > PAUSE_ENTRE_SERIES_MS) return;
  try {
    const serie = await statistiques.serie();
    if (serie?.fatigue === undefined || serie.debut === serieAlertee) return;
    serieAlertee = serie.debut;
    const { parties, victoires, defaites, note, noteHabituelle } = serie.fatigue;
    notifie(
      "Une pause ?",
      `${parties} dernières parties : ${victoires} V / ${defaites} D, note ${enNote(note)} (${enNote(noteHabituelle)} d'habitude).`,
    );
  } catch (erreur) {
    console.error(`Fatigue non evaluee : ${String(erreur)}`);
  }
}

/** Ce que la notification de fin de serie dit : le bilan, et la note si la serie compte des matchs. */
async function texteDeFinDeSerie(): Promise<string> {
  const { serie } = historique.liste(1);
  const victoires = serie.filter((partie) => partie.resultat === "Victory").length;
  const defaites = serie.filter((partie) => partie.resultat === "Defeat").length;
  const resume = await statistiques.serie().catch(() => undefined);
  // Une serie de Salmon Run seule n'a pas de note : la derniere notee est une autre.
  const laMeme = resume !== undefined && serie.some((p) => p.debut !== undefined && Date.parse(p.debut) === Date.parse(resume.debut));
  const habitude = resume?.habitude?.note;
  const note =
    laMeme && resume.note !== undefined
      ? `, note ${enNote(resume.note)}${habitude === undefined ? "" : ` (${enNote(habitude)} d'habitude)`}`
      : "";
  return `${serie.length} parties, ${victoires} V / ${defaites} D${note}. Cliquez pour en voir le résumé.`;
}

/** Previent la fenetre que la serie est finie : elle propose le compte rendu. */
function annonceLaFinDeSerie(): void {
  for (const fenetre of BrowserWindow.getAllWindows()) {
    if (!fenetre.webContents.isDestroyed()) fenetre.webContents.send(IPC.serieTerminee);
  }
}

/**
 * Fin de serie, arret apres inactivite, demarrage a heure fixe (voir
 * `automatismes.ts`). `veille` est declaree plus bas : elle n'est appelee
 * qu'a l'echeance d'une minuterie.
 */
const automatismes = creeLesAutomatismes({
  finDeSerieMs: PAUSE_ENTRE_SERIES_MS,
  arretApresMs: REGLAGES.veille.arretApresMinutes * 60_000,
  heureDeDemarrage: REGLAGES.veille.heureDeDemarrage,
  veilleEnCours: () => veille.etat().statut === "en-cours",
  demarreLaVeille: () => {
    veille.demarre();
  },
  arreteLaVeille: () => {
    void veille.arrete();
  },
  onFinDeSerie: () => {
    void texteDeFinDeSerie()
      .then((texte) => notifie("Série terminée", texte, annonceLaFinDeSerie))
      .catch((erreur) => console.error(`Fin de serie non annoncee : ${String(erreur)}`));
    annonceLaFinDeSerie();
  },
  onArretAutomatique: () =>
    notifie(
      "Veille arrêtée",
      `Aucune partie depuis ${REGLAGES.veille.arretApresMinutes} minutes : la veille s'est arrêtée seule.`,
    ),
});

/** Derniere alerte annoncee : on ne previent qu'a son apparition, ou quand elle s'aggrave. */
let alerteAnnoncee: AlerteDeVeille | undefined;

/** Dernier statut de la veille annonce a l'emulateur, dont le bouton en depend. */
let statutAnnonce: StatutDeVeille = "arretee";

/**
 * Veille s3s (voir `src/veille.ts`). Une seule pour l'application : son etat
 * survit a un rechargement de la fenetre, qui le relit par `veilleEtat`.
 * Chaque changement part a toutes les fenetres ouvertes.
 */
const veille = creeLaVeille({
  lance: spawn,
  plateforme: process.platform,
  reglage: REGLAGES.veille,
  onPartie: (partie) => {
    historique.surPartie(partie);
    automatismes.surPartie(partie.statut);
    previensDeLaPartie(partie);
  },
  onChange: (etat) => {
    for (const fenetre of BrowserWindow.getAllWindows()) {
      if (!fenetre.webContents.isDestroyed()) fenetre.webContents.send(IPC.veilleProgress, etat);
    }
    if (etat.alerte !== undefined && etat.alerte !== alerteAnnoncee) previensDeLAlerte(etat.alerte);
    alerteAnnoncee = etat.alerte;
    if (etat.statut !== statutAnnonce) {
      statutAnnonce = etat.statut;
      void emulateur.rafraichis();
      if (etat.statut === "en-cours") automatismes.surVeilleDemarree();
      if (etat.statut === "arretee") automatismes.surVeilleArretee();
    }
  },
});

ipcMain.handle(IPC.veilleEtat, () => veille.etat());

/**
 * « Renvoyer » : la veille relancee commence par son rattrapage (`-r`), qui
 * envoie toute partie absente de stat.ink, les echecs compris.
 */
ipcMain.handle(IPC.veilleRenvoie, async () => {
  if (veille.etat().statut !== "arretee") {
    await veille.arrete();
    await veille.attendsLaFin(DELAI_DE_FIN_DE_VEILLE_MS);
  }
  return veille.demarre();
});

ipcMain.handle(IPC.veilleStart, () => veille.demarre());

ipcMain.handle(IPC.veilleStop, () => veille.arrete());

ipcMain.handle(IPC.veilleVerifie, () => veille.verifieMaintenant());

ipcMain.handle(IPC.veilleForce, () => veille.forceEtRelance());

ipcMain.handle(IPC.veilleCapture, (_event, chemin: unknown) =>
  typeof chemin === "string" ? veille.capture(chemin) : undefined,
);

/**
 * L'emulateur de STU, ouvert avec sa fenetre quand la session Nintendo est
 * perdue. Son bouton depend de la veille : on lui passe son statut.
 */
const emulateur = creeLEmulateur({
  lance: spawn,
  plateforme: process.platform,
  reglage: REGLAGES.veille,
  statutDeVeille: () => veille.etat().statut,
  onChange: (etat) => {
    for (const fenetre of BrowserWindow.getAllWindows()) {
      if (!fenetre.webContents.isDestroyed()) fenetre.webContents.send(IPC.emulateurProgress, etat);
    }
  },
});

ipcMain.handle(IPC.emulateurEtat, () => emulateur.rafraichis());

ipcMain.handle(IPC.emulateurOuvre, () => emulateur.ouvre());

ipcMain.handle(IPC.emulateurEteint, () => emulateur.eteint());

/*
 * Reglages. Les constantes du noyau (types, seuils, dossiers) sont lues une
 * fois, au chargement des modules : un reglage enregistre ne s'applique qu'au
 * prochain demarrage. L'ecran le dit, et propose de redemarrer.
 */
const memesReglages = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

ipcMain.handle(IPC.readSettings, (): EcranDesReglages => {
  const commun = {
    chemin: cheminDesReglages(),
    actifs: REGLAGES,
    defauts: REGLAGES_PAR_DEFAUT,
    descriptions: DESCRIPTION_DES_SEUILS,
    sections: SECTIONS.map((cle) => ({ cle, libelle: LIBELLES_SECTIONS[cle] })),
    armes: armesConnues(),
  };
  try {
    const reglages = chargeLesReglages();
    return { ...commun, reglages, enAttente: !memesReglages(reglages, REGLAGES) };
  } catch (erreur) {
    // Un fichier casse apres le demarrage : l'ecran s'ouvre quand meme, sur
    // ce qui tourne, et enregistrer le remplacera par un fichier valide.
    return {
      ...commun,
      reglages: REGLAGES,
      enAttente: false,
      erreur: erreur instanceof Error ? erreur.message : String(erreur),
    };
  }
});

ipcMain.handle(IPC.saveSettings, async (_event, brut: unknown) => {
  const reglages = await puisSauvegarde(enregistreLesReglages(brut));
  return { reglages, enAttente: !memesReglages(reglages, REGLAGES) };
});

/** Vrai quand la fermeture en cours doit rouvrir l'application. */
let relanceDemandee = false;

/**
 * La nouvelle instance attend au plus ce delai que la veille de l'ancienne
 * finisse sa verification finale (et Splashcat) avant de demarrer.
 */
const DELAI_DE_FIN_DE_VEILLE_MS = 180_000;

/**
 * `relaunch` puis `quit` : le nouveau processus reprend les memes arguments,
 * donc le drapeau `--use-angle` que `lanceApp.ts` pose sous WSL. `quit` et
 * non `exit` : `exit` saute `before-quit`, et la veille, jamais arretee,
 * tournait alors seule, hors de portee de la nouvelle instance qui butait
 * sur son verrou.
 */
ipcMain.handle(IPC.relaunchApp, () => {
  relanceDemandee = true;
  app.relaunch();
  app.quit();
});

void app.whenReady().then(() => {
  createWindow();
  // Rattrapage : recopie ce qu'une session precedente n'aurait pas pu copier.
  sauvegarde.demande();
  // Si le cron tient deja la synchro, la veille cede la place et le dit.
  if (REGLAGES.veille.auDemarrage) veille.demarre();
  // Les matchs envoyes depuis la derniere fois (par le cron, notamment).
  void historique.synchronise();
  // Les facteurs d'arme de Splatelo, relus s'ils ont plus d'un jour.
  void facteursDesArmes.lis();
  // OBS accompagne les sessions : lance s'il ne tourne pas, laisse tel quel sinon.
  void demarreObsSiBesoin({
    lance: spawn,
    commandes: commandesObs(process.platform, sousWslActif, process.env["ProgramFiles"]),
    existe: existsSync,
  }).then((resultat) => {
    const message = messageObs(resultat);
    if (message === undefined) return;
    if (resultat.etat === "introuvable" || resultat.etat === "echec") console.error(message);
    else console.log(message);
  });

  // Sous macOS, cliquer l'icone du dock rouvre une fenetre sans relancer l'appli.
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

/** Vrai une fois l'arret de la veille demande par la fermeture. */
let veilleArreteeAvantDeQuitter = false;

/** Vrai une fois l'extinction de l'emulateur demandee par la fermeture. */
let emulateurEteintAvantDeQuitter = false;

/**
 * Une sauvegarde programmee ou en cours part avant de quitter, plutot que
 * d'attendre le prochain demarrage. Un echec ne retient pas la fermeture :
 * `lanceMaintenant` ne rejette jamais.
 */
app.on("before-quit", (evenement) => {
  // Une veille qui tourne recoit son Ctrl+C avant la fermeture : elle finit
  // sa verification finale seule, sa sortie allant au journal sur disque
  // (voir `scriptDeLancement`). On n'attend que la transmission de l'arret,
  // et une seule fois : un arret refuse ne doit pas retenir la fermeture.
  if (veille.etat().statut === "en-cours" && !veilleArreteeAvantDeQuitter) {
    veilleArreteeAvantDeQuitter = true;
    evenement.preventDefault();
    // Pour un redemarrage, on attend en plus la fin reelle de la veille : la
    // nouvelle instance relance la sienne, qui buterait sinon sur le verrou
    // encore tenu par l'ancienne. La fenetre montre l'arret en cours.
    void veille
      .arrete()
      .then(() => (relanceDemandee ? veille.attendsLaFin(DELAI_DE_FIN_DE_VEILLE_MS) : undefined))
      .then(() => app.quit());
    return;
  }
  // L'emulateur ouvert par l'application s'eteint proprement : fermer sa
  // fenetre ou le tuer perdrait la connexion a la Nintendo Switch App. Une
  // seule tentative, 30 s au plus (voir `eteintSiOuvertParNous`).
  if (emulateur.etat().ouvertParNous && !emulateurEteintAvantDeQuitter) {
    emulateurEteintAvantDeQuitter = true;
    evenement.preventDefault();
    void emulateur.eteintSiOuvertParNous().then(() => app.quit());
    return;
  }
  if (!sauvegarde.enAttente()) return;
  evenement.preventDefault();
  void sauvegarde.lanceMaintenant().then(() => app.quit());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
