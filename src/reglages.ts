/**
 * Reglages de l'utilisateur, lus dans `settings.json` a la racine du depot.
 *
 * Le fichier est facultatif et partiel : on n'y ecrit que ce qu'on veut changer,
 * tout le reste garde sa valeur par defaut (`REGLAGES_PAR_DEFAUT`). Il est
 * ignore par git - il porte le compte stat.ink de chacun ; `settings.exemple.json`
 * montre toutes les cles.
 *
 * La lecture est **stricte** : une clé inconnue ou une valeur hors bornes
 * arrete le programme avec un message qui la nomme. Une faute de frappe
 * (`"utilisateurs"`) ignoree en silence laisserait croire a un reglage pris en
 * compte ; c'est pire qu'un refus.
 *
 * Ce module ne depend d'aucun autre du depot : `config.ts`, `sessionMeta.ts`
 * et `report/seuils.ts` en tirent leurs constantes, et il ne doit pas les
 * importer en retour.
 *
 * Chemin : `SPLATOON_SETTINGS` s'il est defini, `settings.json` sinon. Une
 * valeur vide desactive la lecture - c'est ce que font les tests, pour que les
 * reglages personnels ne changent pas leur resultat.
 */

import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { SECTIONS, type SectionCompteRendu } from "./report/sectionsConnues.ts";

export type Seuils = {
  serieFinaleMinimale: number;
  serieInitialeMinimale: number;
  mancheCourteSecondes: number;
  defaiteSerreeEcart: number;
  baisseDeRegimeRelative: number;
  modeEnEchecManches: number;
  modeEnEchecStages: number;
  meilleurModeManches: number;
  partDeSessionReguliere: number;
  medaillesCitees: number;
};

/**
 * Ce que je me fixe sur une manche jouee avec une arme donnee. Chaque borne
 * est facultative : une arme peut n'avoir qu'un objectif.
 */
export type ObjectifsArme = {
  /** Morts a ne pas depasser sur la manche. */
  mortsMax?: number;
  /** Speciaux a declencher au moins sur la manche. */
  speciauxMin?: number;
};

export type Reglages = {
  /** Compte stat.ink interroge par defaut. */
  utilisateur: string;
  /** Natures de session proposees, dans l'ordre des menus. */
  typesDeSession: string[];
  /** Sections cochees a l'ouverture d'une fiche, et par defaut en ligne de commande. */
  sectionsParDefaut: SectionCompteRendu[];
  /** Case « compte rendu en tete de planche » cochee a l'ouverture. */
  enteteParDefaut: boolean;
  /**
   * Fenetre sans barre de titre ni barre de menu : l'application dessine sa
   * propre bande en haut, aux couleurs du jeu, et les boutons de fenetre
   * restent ceux du systeme. Actif par defaut : c'est l'allure voulue ; `false`
   * rend la barre du systeme a qui prefere.
   */
  fenetreSansBarres: boolean;
  dossiers: { sessions: string; planches: string; pictos: string };
  seuils: Seuils;
  /**
   * Mes objectifs par arme, indexes par cle stat.ink (`nzap85`). Ils sont
   * verifies manche par manche, sur les seules manches jouees avec l'arme.
   */
  objectifsParArme: Record<string, ObjectifsArme>;
  /**
   * Copie de `settings.json` et des sessions apres chaque ecriture, et au
   * demarrage. `dossier` vide : `Mon Drive\Splatoon Statistics` sous le
   * dossier personnel (voir `src/sauvegarde.ts`).
   */
  sauvegarde: { automatique: boolean; dossier: string };
  /**
   * Veille s3s lancee par le bouton de la fenetre (voir `src/veille.ts`).
   * `distribution` vide : la distribution WSL par defaut, depuis Windows.
   * `auDemarrage` : la veille part seule a l'ouverture de l'application.
   * `heureDeDemarrage` (`HH:MM`, vide : jamais) : elle part seule chaque jour
   * a cette heure si l'application est ouverte. `arretApresMinutes` (0 :
   * jamais) : elle s'arrete seule apres ce temps sans partie nouvelle.
   */
  veille: {
    commande: string;
    distribution: string;
    auDemarrage: boolean;
    heureDeDemarrage: string;
    arretApresMinutes: number;
  };
  /**
   * Notifications du systeme : partie envoyee, envoi rate, veille arretee,
   * serie terminee, alerte de fatigue.
   */
  notifications: boolean;
  /**
   * Webhook Discord ou envoyer le compte rendu et la planche
   * (`https://discord.com/api/webhooks/...`). Vide : pas de bouton d'envoi.
   */
  discord: { webhook: string };
  /** Comptes stat.ink des joueurs du club, compares dans les statistiques. */
  club: { comptes: string[] };
  /**
   * Executable du navigateur qui ouvre les liens stat.ink. Vide : celui du
   * systeme (`$BROWSER` puis `xdg-open` sous Linux, le navigateur par defaut
   * sous Windows). Un chemin Windows (`C:\\...`) marche aussi sous WSL : il
   * est traduit vers `/mnt/c/...` a l'ouverture (voir `src/lienExterne.ts`).
   */
  navigateur: string;
  /**
   * Parties de l'historique montrees d'abord dans « Parties envoyées », puis
   * ajoutees a chaque « Voir plus ». Entier de `PARTIES_AFFICHEES_MIN` a
   * `PARTIES_AFFICHEES_MAX`.
   */
  partiesAffichees: number;
};

export const ARRET_DE_LA_VEILLE_MAX_MINUTES = 600;
export const COMPTES_DU_CLUB_MAX = 12;

export const PARTIES_AFFICHEES_MIN = 5;
export const PARTIES_AFFICHEES_MAX = 200;

export const REGLAGES_PAR_DEFAUT: Reglages = {
  utilisateur: "Gloup",
  typesDeSession: ["intra", "scrim", "compet", "open", "autre"],
  sectionsParDefaut: [...SECTIONS],
  enteteParDefaut: false,
  fenetreSansBarres: true,
  dossiers: {
    sessions: "data/sessions",
    planches: "data/planches",
    // L'application packagee embarque ses pictos et pose cette variable
    // (voir `src/electron/demarrage.ts`) ; un `settings.json` l'emporte.
    pictos: process.env["SPLATOON_PICTOS_PAR_DEFAUT"] ?? "assets/splatoon",
  },
  seuils: {
    serieFinaleMinimale: 3,
    serieInitialeMinimale: 3,
    mancheCourteSecondes: 180,
    defaiteSerreeEcart: 5,
    baisseDeRegimeRelative: 0.25,
    modeEnEchecManches: 2,
    modeEnEchecStages: 2,
    meilleurModeManches: 2,
    partDeSessionReguliere: 0.5,
    medaillesCitees: 4,
  },
  objectifsParArme: {},
  sauvegarde: { automatique: true, dossier: "" },
  veille: { commande: "s3s-sync -r -M 60", distribution: "", auDemarrage: true, heureDeDemarrage: "", arretApresMinutes: 0 },
  notifications: true,
  discord: { webhook: "" },
  club: { comptes: [] },
  navigateur: "",
  partiesAffichees: 30,
};

/**
 * Ce que chaque seuil decide, dit pour l'ecran des reglages.
 *
 * Ecrit ici plutot que dans la fenetre : la liste des seuils ne vit qu'a un
 * endroit, et le type `Record<keyof Seuils, ...>` refuse qu'un seuil ajoute
 * soit oublie a l'ecran. `unite` vaut « % » pour les parts : la fenetre les
 * affiche en pourcentage et les rend en fraction.
 */
export const DESCRIPTION_DES_SEUILS: Record<
  keyof Seuils,
  { libelle: string; section: string; unite: string; explication: string }
> = {
  serieInitialeMinimale: {
    libelle: "Série de victoires en ouverture",
    section: "Courbe de session",
    unite: "victoires",
    explication:
      "Nombre de victoires d'affilée en début de session à partir duquel le compte rendu écrit « Entrée en matière : N victoires d'affilée ». En dessous, un bon départ n'est pas mentionné.",
  },
  serieFinaleMinimale: {
    libelle: "Série de défaites en fin de session",
    section: "Courbe de session",
    unite: "défaites",
    explication:
      "Nombre de défaites d'affilée pour terminer à partir duquel le compte rendu parle de décrochage (« La session décroche à 22:10 »). Plus la valeur est basse, plus vite une fin difficile est signalée.",
  },
  mancheCourteSecondes: {
    libelle: "Durée d'un écrasement",
    section: "Courbe de session",
    unite: "secondes",
    explication:
      "Une défaite plus courte que cette durée est listée comme écrasement : un KO encaissé avant toute mise en place. Une manche complète dure environ 5 minutes (300 s). Les victoires rapides ne sont pas concernées.",
  },
  defaiteSerreeEcart: {
    libelle: "Écart d'une défaite serrée",
    section: "Courbe de session",
    unite: "points",
    explication:
      "Une défaite dont l'écart au score ne dépasse pas cette valeur est listée comme défaite serrée. L'écart se compte en points dans les modes objectif, et en points de pourcentage en Guerre de territoire.",
  },
  baisseDeRegimeRelative: {
    libelle: "Baisse de régime",
    section: "Courbe de session",
    unite: "%",
    explication:
      "Compare mes éliminations par manche entre la première et la seconde moitié de session. Si la baisse atteint cette part, le compte rendu la signale (« passent de 4,2 à 2,9 »). En dessous, c'est considéré comme du bruit.",
  },
  modeEnEchecManches: {
    libelle: "Mode en échec : manches",
    section: "Carte des modes",
    unite: "manches",
    explication:
      "Nombre minimal de manches jouées dans un mode sans aucune victoire pour que le compte rendu conclue que c'est le mode qui pose problème. Va avec le seuil suivant : les deux doivent être atteints.",
  },
  modeEnEchecStages: {
    libelle: "Mode en échec : stages différents",
    section: "Carte des modes",
    unite: "stages",
    explication:
      "Nombre minimal de stages différents sur lesquels ce mode a été perdu. Perdre deux fois sur le même stage accuse le stage ; perdre sur plusieurs accuse le mode (« Ce n'est donc pas la carte, c'est le mode »).",
  },
  meilleurModeManches: {
    libelle: "Point fort : manches minimales",
    section: "Carte des modes",
    unite: "manches",
    explication:
      "Nombre minimal de manches pour qu'un mode puisse être désigné comme « le mode qui nous a tenus ». Sans ce plancher, un mode joué et gagné une seule fois passerait devant un mode gagné deux fois sur trois.",
  },
  partDeSessionReguliere: {
    libelle: "Présence d'un joueur régulier",
    section: "Bulletin de rôle et Scouting",
    unite: "%",
    explication:
      "Part des manches qu'un joueur doit avoir jouées pour compter comme régulier. Seuls les réguliers sont comparés dans le bulletin et listés dans le scouting et les blocs d’équipe de la planche : un remplaçant de deux manches ne se compare pas à qui a tout joué. Les adversaires en dessous sont seulement comptés.",
  },
  medaillesCitees: {
    libelle: "Médailles citées",
    section: "Bulletin de rôle",
    unite: "médailles",
    explication:
      "Nombre de médailles, les plus fréquentes d'abord, citées dans le bulletin de rôle et affichées dans le bulletin de la planche.",
  },
};

/** Comment verifier chaque seuil : un entier au moins égal à 1, ou une part de ]0, 1]. */
const NATURE_DES_SEUILS: Record<keyof Seuils, "entier" | "part"> = {
  serieFinaleMinimale: "entier",
  serieInitialeMinimale: "entier",
  mancheCourteSecondes: "entier",
  defaiteSerreeEcart: "entier",
  baisseDeRegimeRelative: "part",
  modeEnEchecManches: "entier",
  modeEnEchecStages: "entier",
  meilleurModeManches: "entier",
  partDeSessionReguliere: "part",
  medaillesCitees: "entier",
};

const estUnObjet = (valeur: unknown): valeur is Record<string, unknown> =>
  typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);

/** Refuse toute cle hors de `connues`, en nommant la premiere trouvee. */
function refuseLesClesInconnues(objet: Record<string, unknown>, connues: readonly string[], ou: string): void {
  const inconnue = Object.keys(objet).find((cle) => !connues.includes(cle));
  if (inconnue !== undefined) {
    throw new Error(`${ou} : clé inconnue "${inconnue}". Clés acceptées : ${connues.join(", ")}.`);
  }
}

/** Un webhook Discord : seule adresse a laquelle l'application envoie un compte rendu. */
export function estUnWebhookDiscord(adresse: string): boolean {
  return /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(adresse);
}

function texteNonVide(valeur: unknown, ou: string): string {
  if (typeof valeur !== "string" || valeur.trim() === "") {
    throw new Error(`${ou} : texte non vide attendu.`);
  }
  return valeur.trim();
}

/**
 * Valide un contenu de `settings.json` et le complete par les valeurs par
 * defaut. `source` sert aux messages : c'est ce que l'utilisateur doit ouvrir.
 */
export function valideLesReglages(brut: unknown, source = "settings.json"): Reglages {
  if (!estUnObjet(brut)) throw new Error(`${source} : un objet JSON est attendu.`);
  refuseLesClesInconnues(brut, Object.keys(REGLAGES_PAR_DEFAUT), source);

  const reglages: Reglages = structuredClone(REGLAGES_PAR_DEFAUT);

  if (brut.utilisateur !== undefined) {
    reglages.utilisateur = texteNonVide(brut.utilisateur, `${source}, "utilisateur"`);
  }

  if (brut.typesDeSession !== undefined) {
    const ou = `${source}, "typesDeSession"`;
    if (!Array.isArray(brut.typesDeSession) || brut.typesDeSession.length === 0) {
      throw new Error(`${ou} : liste non vide attendue.`);
    }
    // Le type finit dans le fichier de session et dans le titre du compte
    // rendu (« Open du 13/09 ») : des minuscules, des chiffres, des tirets.
    const types = brut.typesDeSession.map((type) => {
      if (typeof type !== "string" || !/^[a-z0-9-]{1,20}$/.test(type)) {
        throw new Error(`${ou} : "${String(type)}" n'est pas un type valide (minuscules, chiffres, tirets).`);
      }
      return type;
    });
    const doublon = types.find((type, index) => types.indexOf(type) !== index);
    if (doublon !== undefined) throw new Error(`${ou} : "${doublon}" apparaît deux fois.`);
    reglages.typesDeSession = types;
  }

  if (brut.sectionsParDefaut !== undefined) {
    const ou = `${source}, "sectionsParDefaut"`;
    if (!Array.isArray(brut.sectionsParDefaut)) throw new Error(`${ou} : liste attendue.`);
    const inconnue = brut.sectionsParDefaut.find(
      (section) => !(SECTIONS as readonly unknown[]).includes(section),
    );
    if (inconnue !== undefined) {
      throw new Error(`${ou} : section inconnue "${String(inconnue)}". Sections : ${SECTIONS.join(", ")}.`);
    }
    // Dans l'ordre du document, quel que soit l'ordre ecrit.
    reglages.sectionsParDefaut = SECTIONS.filter((section) =>
      (brut.sectionsParDefaut as unknown[]).includes(section),
    );
  }

  for (const cle of ["enteteParDefaut", "fenetreSansBarres"] as const) {
    if (brut[cle] === undefined) continue;
    if (typeof brut[cle] !== "boolean") throw new Error(`${source}, "${cle}" : true ou false attendu.`);
    reglages[cle] = brut[cle];
  }

  if (brut.dossiers !== undefined) {
    const ou = `${source}, "dossiers"`;
    if (!estUnObjet(brut.dossiers)) throw new Error(`${ou} : objet attendu.`);
    refuseLesClesInconnues(brut.dossiers, Object.keys(REGLAGES_PAR_DEFAUT.dossiers), ou);
    for (const cle of Object.keys(reglages.dossiers) as (keyof Reglages["dossiers"])[]) {
      const valeur = brut.dossiers[cle];
      if (valeur !== undefined) reglages.dossiers[cle] = texteNonVide(valeur, `${ou}.${cle}`);
    }
  }

  if (brut.seuils !== undefined) {
    const ou = `${source}, "seuils"`;
    if (!estUnObjet(brut.seuils)) throw new Error(`${ou} : objet attendu.`);
    refuseLesClesInconnues(brut.seuils, Object.keys(NATURE_DES_SEUILS), ou);
    for (const [cle, nature] of Object.entries(NATURE_DES_SEUILS) as [keyof Seuils, "entier" | "part"][]) {
      const valeur = brut.seuils[cle];
      if (valeur === undefined) continue;
      const valide =
        typeof valeur === "number" &&
        (nature === "entier" ? Number.isInteger(valeur) && valeur >= 1 : valeur > 0 && valeur <= 1);
      if (!valide) {
        throw new Error(
          `${ou}.${cle} : ${nature === "entier" ? "entier au moins égal à 1" : "nombre entre 0 (exclu) et 1"} attendu.`,
        );
      }
      reglages.seuils[cle] = valeur as number;
    }
  }

  if (brut.sauvegarde !== undefined) {
    const ou = `${source}, "sauvegarde"`;
    if (!estUnObjet(brut.sauvegarde)) throw new Error(`${ou} : objet attendu.`);
    refuseLesClesInconnues(brut.sauvegarde, Object.keys(REGLAGES_PAR_DEFAUT.sauvegarde), ou);
    const { automatique, dossier } = brut.sauvegarde;
    if (automatique !== undefined) {
      if (typeof automatique !== "boolean") throw new Error(`${ou}.automatique : true ou false attendu.`);
      reglages.sauvegarde.automatique = automatique;
    }
    if (dossier !== undefined) {
      // Vide est permis : c'est la destination par defaut, Google Drive.
      if (typeof dossier !== "string") throw new Error(`${ou}.dossier : texte attendu.`);
      reglages.sauvegarde.dossier = dossier.trim();
    }
  }

  if (brut.veille !== undefined) {
    const ou = `${source}, "veille"`;
    if (!estUnObjet(brut.veille)) throw new Error(`${ou} : objet attendu.`);
    refuseLesClesInconnues(brut.veille, Object.keys(REGLAGES_PAR_DEFAUT.veille), ou);
    const { commande, distribution, auDemarrage, heureDeDemarrage, arretApresMinutes } = brut.veille;
    if (heureDeDemarrage !== undefined) {
      const heure = typeof heureDeDemarrage === "string" ? heureDeDemarrage.trim() : undefined;
      if (heure === undefined || (heure !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure))) {
        throw new Error(`${ou}.heureDeDemarrage : heure HH:MM attendue (21:00), ou vide.`);
      }
      reglages.veille.heureDeDemarrage = heure;
    }
    if (arretApresMinutes !== undefined) {
      if (
        typeof arretApresMinutes !== "number" ||
        !Number.isInteger(arretApresMinutes) ||
        arretApresMinutes < 0 ||
        arretApresMinutes > ARRET_DE_LA_VEILLE_MAX_MINUTES
      ) {
        throw new Error(`${ou}.arretApresMinutes : entier de 0 a ${ARRET_DE_LA_VEILLE_MAX_MINUTES} attendu (0 : jamais).`);
      }
      reglages.veille.arretApresMinutes = arretApresMinutes;
    }
    if (commande !== undefined) reglages.veille.commande = texteNonVide(commande, `${ou}.commande`);
    if (distribution !== undefined) {
      // Un nom de distribution part en argument de `wsl.exe -d`.
      if (typeof distribution !== "string" || !/^[\w.-]*$/.test(distribution.trim())) {
        throw new Error(`${ou}.distribution : nom de distribution WSL attendu (lettres, chiffres, . _ -), ou vide.`);
      }
      reglages.veille.distribution = distribution.trim();
    }
    if (auDemarrage !== undefined) {
      if (typeof auDemarrage !== "boolean") throw new Error(`${ou}.auDemarrage : true ou false attendu.`);
      reglages.veille.auDemarrage = auDemarrage;
    }
  }

  if (brut.notifications !== undefined) {
    if (typeof brut.notifications !== "boolean") throw new Error(`${source}, "notifications" : true ou false attendu.`);
    reglages.notifications = brut.notifications;
  }

  if (brut.discord !== undefined) {
    const ou = `${source}, "discord"`;
    if (!estUnObjet(brut.discord)) throw new Error(`${ou} : objet attendu.`);
    refuseLesClesInconnues(brut.discord, Object.keys(REGLAGES_PAR_DEFAUT.discord), ou);
    const { webhook } = brut.discord;
    if (webhook !== undefined) {
      const adresse = typeof webhook === "string" ? webhook.trim() : undefined;
      if (adresse === undefined || (adresse !== "" && !estUnWebhookDiscord(adresse))) {
        throw new Error(`${ou}.webhook : adresse https://discord.com/api/webhooks/... attendue, ou vide.`);
      }
      reglages.discord.webhook = adresse;
    }
  }

  if (brut.club !== undefined) {
    const ou = `${source}, "club"`;
    if (!estUnObjet(brut.club)) throw new Error(`${ou} : objet attendu.`);
    refuseLesClesInconnues(brut.club, Object.keys(REGLAGES_PAR_DEFAUT.club), ou);
    const { comptes } = brut.club;
    if (comptes !== undefined) {
      if (!Array.isArray(comptes) || comptes.length > COMPTES_DU_CLUB_MAX) {
        throw new Error(`${ou}.comptes : liste d'au plus ${COMPTES_DU_CLUB_MAX} pseudos stat.ink attendue.`);
      }
      const pseudos = comptes.map((compte) => {
        // Un pseudo stat.ink (`@Gloup`) : lettres, chiffres, tiret bas.
        const pseudo = typeof compte === "string" ? compte.trim().replace(/^@/, "") : "";
        if (!/^[A-Za-z0-9_]{1,30}$/.test(pseudo)) {
          throw new Error(`${ou}.comptes : "${String(compte)}" n'est pas un pseudo stat.ink (lettres, chiffres, _).`);
        }
        return pseudo;
      });
      reglages.club.comptes = [...new Set(pseudos)];
    }
  }

  if (brut.navigateur !== undefined) {
    if (typeof brut.navigateur !== "string") throw new Error(`${source}, "navigateur" : texte attendu.`);
    // L'explorateur Windows copie un chemin entre guillemets (« Copier en tant
    // que chemin ») : on les retire plutot que de refuser ce qu'il produit.
    reglages.navigateur = brut.navigateur.trim().replace(/^"(.*)"$/, "$1").trim();
  }

  if (brut.partiesAffichees !== undefined) {
    const valeur = brut.partiesAffichees;
    if (
      typeof valeur !== "number" ||
      !Number.isInteger(valeur) ||
      valeur < PARTIES_AFFICHEES_MIN ||
      valeur > PARTIES_AFFICHEES_MAX
    ) {
      throw new Error(
        `${source}, "partiesAffichees" : entier de ${PARTIES_AFFICHEES_MIN} a ${PARTIES_AFFICHEES_MAX} attendu.`,
      );
    }
    reglages.partiesAffichees = valeur;
  }

  if (brut.objectifsParArme !== undefined) {
    reglages.objectifsParArme = valideLesObjectifs(brut.objectifsParArme, `${source}, "objectifsParArme"`);
  }

  return reglages;
}

const BORNES_D_OBJECTIF = ["mortsMax", "speciauxMin"] as const;

/**
 * Les objectifs par arme. Une cle d'arme se refuse sur sa forme seulement :
 * la table des noms francais n'est pas exhaustive (les armes au meme nom dans
 * les deux langues n'y sont pas), elle ne peut donc pas servir de liste.
 */
function valideLesObjectifs(brut: unknown, ou: string): Record<string, ObjectifsArme> {
  if (!estUnObjet(brut)) throw new Error(`${ou} : objet attendu.`);
  const objectifs: Record<string, ObjectifsArme> = {};
  for (const [arme, bornes] of Object.entries(brut)) {
    const ici = `${ou}.${arme}`;
    if (!/^[a-z0-9_]{1,40}$/.test(arme)) {
      throw new Error(`${ou} : "${arme}" n'est pas une clé d'arme stat.ink (minuscules, chiffres, soulignés).`);
    }
    if (!estUnObjet(bornes)) throw new Error(`${ici} : objet attendu.`);
    refuseLesClesInconnues(bornes, BORNES_D_OBJECTIF, ici);
    const retenu: ObjectifsArme = {};
    for (const borne of BORNES_D_OBJECTIF) {
      const valeur = bornes[borne];
      if (valeur === undefined) continue;
      if (typeof valeur !== "number" || !Number.isInteger(valeur) || valeur < 0) {
        throw new Error(`${ici}.${borne} : entier positif ou nul attendu.`);
      }
      retenu[borne] = valeur;
    }
    if (Object.keys(retenu).length === 0) {
      throw new Error(`${ici} : au moins un objectif attendu (${BORNES_D_OBJECTIF.join(", ")}).`);
    }
    objectifs[arme] = retenu;
  }
  return objectifs;
}

/**
 * Lit les reglages. Un fichier absent donne les valeurs par defaut ; un
 * fichier illisible ou invalide est une erreur, jamais un retour discret aux
 * valeurs par defaut.
 */
export function chargeLesReglages(chemin: string = cheminDesReglages()): Reglages {
  if (chemin === "") return structuredClone(REGLAGES_PAR_DEFAUT);

  let texte: string;
  try {
    texte = readFileSync(chemin, "utf8");
  } catch (erreur) {
    if ((erreur as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(REGLAGES_PAR_DEFAUT);
    throw erreur;
  }

  let brut: unknown;
  try {
    brut = JSON.parse(texte);
  } catch (erreur) {
    throw new Error(`${chemin} : JSON invalide (${(erreur as Error).message}).`);
  }
  return valideLesReglages(brut, chemin);
}

/** Le fichier lu et ecrit : `SPLATOON_SETTINGS` s'il est defini, `settings.json` sinon. */
export function cheminDesReglages(): string {
  return process.env["SPLATOON_SETTINGS"] ?? "settings.json";
}

/**
 * Ce qui differe des valeurs par defaut, et rien d'autre.
 *
 * C'est ce qu'on ecrit : un fichier qui recopierait toutes les valeurs figerait
 * aussi celles qu'on n'a jamais touchees, et un changement de valeur par
 * defaut dans une version suivante ne l'atteindrait plus.
 */
export function ecartAuxDefauts(reglages: Reglages): Partial<Record<keyof Reglages, unknown>> {
  const ecart: Record<string, unknown> = {};
  const defauts = REGLAGES_PAR_DEFAUT as unknown as Record<string, unknown>;
  const valeurs = reglages as unknown as Record<string, unknown>;
  const pareil = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  for (const cle of Object.keys(REGLAGES_PAR_DEFAUT)) {
    const valeur = valeurs[cle];
    const defaut = defauts[cle];
    // Les objets imbriques a cles fixes (dossiers, seuils) s'ecrivent eux
    // aussi en partiel. Les objectifs, indexes par arme, s'ecrivent entiers :
    // leur defaut est vide, un ecart cle par cle n'y trouverait rien.
    if (cle !== "objectifsParArme" && typeof defaut === "object" && defaut !== null && !Array.isArray(defaut)) {
      const sous: Record<string, unknown> = {};
      for (const [souscle, sousdefaut] of Object.entries(defaut)) {
        const sousvaleur = (valeur as Record<string, unknown>)[souscle];
        if (!pareil(sousvaleur, sousdefaut)) sous[souscle] = sousvaleur;
      }
      if (Object.keys(sous).length > 0) ecart[cle] = sous;
    } else if (!pareil(valeur, defaut)) {
      ecart[cle] = valeur;
    }
  }
  return ecart;
}

/**
 * Valide puis ecrit des reglages, en ne gardant que l'ecart aux valeurs par
 * defaut. Rend les reglages complets, tels qu'ils seront lus au prochain
 * demarrage. Rien n'est ecrit si la validation echoue.
 */
export async function enregistreLesReglages(brut: unknown, chemin: string = cheminDesReglages()): Promise<Reglages> {
  if (chemin === "") {
    throw new Error("La lecture des réglages est désactivée (SPLATOON_SETTINGS vide) : rien à enregistrer.");
  }
  const reglages = valideLesReglages(brut, chemin);
  await writeFile(chemin, `${JSON.stringify(ecartAuxDefauts(reglages), null, 2)}\n`, "utf8");
  return reglages;
}

/**
 * Les reglages du processus, lus une fois au demarrage.
 *
 * Un reglage invalide est refuse ici, au chargement du module - avant le
 * `catch` des points d'entree. En ligne de commande, on imprime le message seul
 * plutot qu'une pile d'appels ou il se noie. Sous Electron, l'erreur remonte :
 * la boite de dialogue d'erreur du processus principal l'affiche, alors qu'un
 * `exit` fermerait l'application sans rien dire.
 */
function reglagesDuProcessus(): Reglages {
  try {
    return chargeLesReglages();
  } catch (erreur) {
    if (process.versions["electron"] !== undefined) throw erreur;
    console.error(`Réglages refusés. ${erreur instanceof Error ? erreur.message : String(erreur)}`);
    process.exit(1);
  }
}

export const REGLAGES: Reglages = reglagesDuProcessus();
