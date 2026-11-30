/**
 * Inventaire des sessions deja ecrites sur disque.
 *
 * Sert la colonne de gauche de l'interface graphique : on veut un resume par
 * session, sans garder les matchs en memoire une fois le bilan calcule.
 */

import { readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { DEFAULT_OUT_DIR } from "./config.ts";
import type { SessionType } from "./sessionMeta.ts";
import type { StatinkBattle } from "./statink/types.ts";
import { buildSessionFile, parseSessionFile, sessionWindowOf, writeSessionAt } from "./store.ts";
import type { SessionFile } from "./store.ts";
import type { BattleFilters } from "./statink/url.ts";

/** Bilan d'une session : victoires, defaites, egalites. */
export type SessionResults = {
  win: number;
  lose: number;
  draw: number;
};

/** Ce qu'on retient d'une session sans ouvrir le detail des matchs. */
export type SessionSummary = {
  /** Chemin du fichier, pour le relire quand on voudra son detail. */
  path: string;
  user: string;
  name?: string;
  type?: SessionType;
  /** Objectif de session saisi a la main. Absent s'il n'a jamais ete rempli. */
  objectif?: string;
  /** Ressenti saisi a la main. Absent s'il n'a jamais ete rempli. */
  ressenti?: string;
  /** Nom de mon equipe. Absent s'il n'a jamais ete rempli. */
  nomEquipe?: string;
  /** Nom de l'equipe adverse. Absent s'il n'a jamais ete rempli. */
  nomEquipeAdverse?: string;
  fetchedAt: string;
  window: { from: string; to: string };
  battleCount: number;
  results: SessionResults;
  /**
   * Les `uuid` stat.ink des matchs gardes, pour retrouver la session dans
   * l'historique. Absent d'un resume d'avant leur ajout.
   */
  matchs?: string[];
};

export type ListSessionsResult = {
  /** De la session la plus recente a la plus ancienne. */
  sessions: SessionSummary[];
  /**
   * Fichiers qu'on n'a pas su lire. Ils sont signales plutot que de faire
   * echouer tout l'inventaire : un fichier abime ne doit pas cacher les autres.
   */
  errors: { path: string; message: string }[];
};

/** Compte les victoires, defaites et egalites d'une liste de matchs. */
export function tallyResults(battles: StatinkBattle[]): SessionResults {
  const results: SessionResults = { win: 0, lose: 0, draw: 0 };
  for (const battle of battles) {
    const result = battle.result;
    if (result === "win" || result === "lose" || result === "draw") {
      results[result] += 1;
    }
  }
  return results;
}

/**
 * Reduit une session a son resume. Le tableau de matchs sert au bilan puis
 * n'est plus reference : c'est ce qui permet de parcourir toute l'archive sans
 * la garder entiere en memoire.
 */
export function summarizeSessionFile(
  file: SessionFile,
  path: string,
): SessionSummary {
  return {
    path,
    user: file.user,
    ...(file.name !== undefined ? { name: file.name } : {}),
    ...(file.type !== undefined ? { type: file.type } : {}),
    ...(file.objectif !== undefined ? { objectif: file.objectif } : {}),
    ...(file.ressenti !== undefined ? { ressenti: file.ressenti } : {}),
    ...(file.nomEquipe !== undefined ? { nomEquipe: file.nomEquipe } : {}),
    ...(file.nomEquipeAdverse !== undefined ? { nomEquipeAdverse: file.nomEquipeAdverse } : {}),
    fetchedAt: file.fetchedAt,
    window: { from: file.window.from, to: file.window.to },
    battleCount: file.battleCount,
    results: tallyResults(file.battles),
    matchs: file.battles.map((battle) => battle.uuid),
  };
}

/**
 * Index des resumes, ecrit a cote des sessions. Version 2 : les resumes
 * portent les `uuid` des matchs ; un index plus ancien se reconstruit. Un point en tete : il n'est
 * pas une session, et l'inventaire ignore les fichiers caches.
 */
export const FICHIER_DES_RESUMES = ".resumes.json";

/**
 * Un resume par nom de fichier, valable tant que le fichier garde sa taille et
 * sa date de modification. Une session pese de 600 Ko a 1 Mo : sans lui,
 * chaque inventaire - au demarrage, et apres chaque enregistrement - relirait
 * et analyserait toute l'archive pour n'en garder que quelques champs.
 */
type IndexDesResumes = {
  version: 2;
  fichiers: Record<string, { mtimeMs: number; size: number; resume: Omit<SessionSummary, "path"> }>;
};

/** L'index, ou un index vide s'il est absent ou illisible : il se reconstruit. */
async function litLIndex(outDir: string): Promise<IndexDesResumes["fichiers"]> {
  try {
    const index = JSON.parse(await readFile(join(outDir, FICHIER_DES_RESUMES), "utf8")) as IndexDesResumes;
    if (index?.version === 2 && index.fichiers !== null && typeof index.fichiers === "object") {
      return index.fichiers;
    }
  } catch {
    // Absent ou abime : on repart de zero.
  }
  return {};
}

/**
 * Lit les sessions ecrites dans `outDir`.
 *
 * Un dossier absent n'est pas une erreur : c'est l'etat normal avant la
 * premiere recuperation.
 *
 * Seules les sessions nouvelles ou modifiees depuis l'inventaire precedent
 * sont relues ; les autres sortent de l'index (`FICHIER_DES_RESUMES`). Ne pas
 * pouvoir l'ecrire n'empeche pas l'inventaire : il sera simplement refait en
 * entier la prochaine fois.
 */
export async function listSessions(
  outDir: string = DEFAULT_OUT_DIR,
): Promise<ListSessionsResult> {
  let fileNames: string[];
  try {
    fileNames = await readdir(outDir);
  } catch {
    return { sessions: [], errors: [] };
  }

  const ancien = await litLIndex(outDir);
  const index: IndexDesResumes["fichiers"] = {};
  let indexChange = false;
  const sessions: SessionSummary[] = [];
  const errors: { path: string; message: string }[] = [];

  for (const fileName of fileNames.sort()) {
    if (!fileName.endsWith(".json") || fileName.startsWith(".")) continue;
    const path = join(outDir, fileName);
    try {
      const infos = await stat(path);
      // A la milliseconde : certains systemes de fichiers ne gardent pas mieux.
      const mtimeMs = Math.floor(infos.mtimeMs);
      const size = infos.size;
      const connu = ancien[fileName];
      if (connu !== undefined && connu.mtimeMs === mtimeMs && connu.size === size) {
        index[fileName] = connu;
        sessions.push({ path, ...connu.resume });
        continue;
      }
      const { path: _path, ...resume } = summarizeSessionFile(
        parseSessionFile(await readFile(path, "utf8")),
        path,
      );
      index[fileName] = { mtimeMs, size, resume };
      indexChange = true;
      sessions.push({ path, ...resume });
    } catch (error) {
      errors.push({
        path,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (indexChange || Object.keys(ancien).length !== Object.keys(index).length) {
    const contenu: IndexDesResumes = { version: 2, fichiers: index };
    await writeFile(join(outDir, FICHIER_DES_RESUMES), `${JSON.stringify(contenu)}\n`, "utf8").catch(
      () => {},
    );
  }

  sessions.sort((a, b) => Date.parse(b.window.from) - Date.parse(a.window.from));

  return { sessions, errors };
}

/**
 * Refuse tout chemin qui sort du dossier des sessions.
 *
 * La fenetre envoie ce chemin : sans ce controle, un rendu compromis ferait
 * lire ou supprimer n'importe quel fichier accessible a l'utilisateur.
 *
 * Le controle syntaxique (`startsWith`/`endsWith`) ne suffit pas seul : un
 * lien symbolique depose dans le dossier des sessions et pointant ailleurs le
 * traverserait sans etre detecte, meme si le lien porte sur un dossier
 * intermediaire du chemin plutot que sur le fichier final. On resout donc
 * aussi la cible reelle avec `realpath`.
 *
 * La racine elle-meme doit passer par `realpath`, pas seulement le chemin
 * demande : si `outDir` (ou l'un de ses dossiers parents) est lui-meme un
 * lien symbolique - un utilisateur qui deporte `data/sessions` sur un autre
 * disque, par exemple -, comparer la cible reelle a la racine syntaxique ne
 * correspondrait jamais, et tout acces serait refuse. C'est aussi ce qui rend
 * la garde independante de la plateforme : sur macOS, `os.tmpdir()` rend un
 * chemin sous `/var`, lui-meme un lien vers `/private/var`.
 *
 * Un echec de `realpath` sur la racine est tolere quand il s'agit d'un
 * dossier absent (ENOENT) : c'est l'etat normal avant la premiere
 * recuperation, la racine syntaxique sert alors de repli. Dans ce cas, le
 * chemin demande echouera de toute facon plus loin (`readFile`/`rm`), puisque
 * rien ne peut exister sous un dossier qui n'existe pas lui-meme.
 *
 * Un echec de `realpath` sur le chemin demande est refuse ici, sans
 * tolerance pour ENOENT : un fichier simplement absent aurait de toute facon
 * fait echouer `readFile`/`rm` en aval, mais un lien symbolique pendouillant
 * depose dans le dossier et pointant hors de celui-ci franchirait sinon la
 * garde. Si la cible apparaissait entre ce controle et l'acces reel
 * (TOCTOU), la lecture ou la suppression porterait alors hors du dossier
 * sans etre interceptee.
 *
 * Un chemin contenant un octet NUL fait lever a Node un `TypeError` avant
 * tout acces disque ; on l'aligne ici sur le message des autres refus plutot
 * que de le laisser filtrer tel quel.
 */
async function cheminDeSession(path: string, outDir: string): Promise<string> {
  const resolu = resolve(path);
  const racineSyntaxique = resolve(outDir);
  if (!resolu.startsWith(racineSyntaxique + sep) || !resolu.endsWith(".json")) {
    throw new Error(`Chemin de session refuse : ${path}`);
  }

  let racine: string;
  try {
    racine = await realpath(racineSyntaxique);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      racine = racineSyntaxique;
    } else {
      throw error;
    }
  }

  let reel: string;
  try {
    reel = await realpath(resolu);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ERR_INVALID_ARG_VALUE") {
      throw new Error(`Chemin de session refuse : ${path}`);
    }
    throw error;
  }
  if (!reel.startsWith(racine + sep)) {
    throw new Error(`Chemin de session refuse : ${path}`);
  }

  return resolu;
}

/**
 * Lit une session complete, matchs compris.
 *
 * Le chemin vient de la fenetre, potentiellement compromise : c'est
 * `cheminDeSession` qui garantit qu'on ne lit jamais un fichier hors du
 * dossier des sessions. L'appelant doit donc s'attendre a un rejet — pas
 * seulement a une session — des que le chemin recu ne designe pas un fichier
 * de ce dossier.
 */
export async function readSession(
  path: string,
  outDir: string = DEFAULT_OUT_DIR,
): Promise<SessionFile> {
  const resolu = await cheminDeSession(path, outDir);
  return parseSessionFile(await readFile(resolu, "utf8"));
}

/**
 * Change le nom et le type d'une session ecrite.
 *
 * Le fichier est reconstruit par `buildSessionFile` plutot que retouche : le
 * format et l'ordre des cles restent identiques a l'ecriture initiale - pour
 * un fichier produit par la version courante. `buildSessionFile` ne connait
 * qu'une liste fermee de champs de niveau fichier ; un champ de ce niveau
 * qu'une version future (ou un depot a la main) aurait ajoute et que celle-ci
 * ignore ne survivrait donc pas a une modification. Les matchs, eux,
 * traversent intacts : `battles` n'est jamais retouche.
 * `fetchedAt` est repris tel quel, c'est la recuperation qui date le fichier.
 *
 * Ecrit sur le chemin deja valide par `cheminDeSession` plutot que de
 * recalculer un nom de fichier depuis le compte et la fenetre : un fichier
 * renomme ou copie a la main garde ainsi son nom, au lieu qu'une modification
 * en ecrive un second a cote sous le nom canonique et laisse l'original
 * intact avec ses anciennes metadonnees.
 *
 * Remplace les metadonnees, ne les fusionne pas : omettre l'un des champs
 * l'efface du fichier plutot que de conserver la valeur existante. C'est
 * voulu, l'appelant est un formulaire qui les pre-remplit tous depuis la
 * session et les renvoie toujours tous ; un futur appel partiel devra relire
 * la session au prealable s'il veut en garder un.
 */
export async function updateSessionMeta(
  path: string,
  meta: {
    name?: string;
    type?: SessionType;
    objectif?: string;
    ressenti?: string;
    nomEquipe?: string;
    nomEquipeAdverse?: string;
  },
  outDir: string = DEFAULT_OUT_DIR,
): Promise<SessionSummary> {
  const resolu = await cheminDeSession(path, outDir);
  const file = parseSessionFile(await readFile(resolu, "utf8"));

  const reconstruit = buildSessionFile({
    user: file.user,
    name: meta.name,
    type: meta.type,
    objectif: meta.objectif,
    ressenti: meta.ressenti,
    nomEquipe: meta.nomEquipe,
    nomEquipeAdverse: meta.nomEquipeAdverse,
    exclues: file.exclues,
    window: sessionWindowOf(file),
    // Le fichier stocke les filtres a plat ; ils repartent tels quels.
    filters: file.filters as BattleFilters,
    battles: file.battles,
    fetchedAt: new Date(file.fetchedAt),
  });

  await writeSessionAt(reconstruit, resolu);
  return summarizeSessionFile(reconstruit, resolu);
}

/**
 * Supprime definitivement une session.
 *
 * Le chemin vient de la fenetre, potentiellement compromise : c'est
 * `cheminDeSession` qui garantit qu'on ne supprime jamais un fichier hors du
 * dossier des sessions. L'appelant doit donc s'attendre a un rejet plutot
 * qu'une suppression des qu'un chemin hors de ce dossier lui est passe.
 */
export async function deleteSession(
  path: string,
  outDir: string = DEFAULT_OUT_DIR,
): Promise<void> {
  await rm(await cheminDeSession(path, outDir));
}

/**
 * La session du meme type jouee juste avant celle de `chemin`, pour comparer
 * l'une a l'autre. Sans type, ou sans session plus ancienne, rien.
 */
export function precedenteDuMemeType(
  sessions: readonly SessionSummary[],
  chemin: string,
): SessionSummary | undefined {
  const courante = sessions.find((session) => session.path === chemin);
  if (courante?.type === undefined) return undefined;
  const debut = Date.parse(courante.window.from);
  return sessions
    .filter((session) => session.type === courante.type && Date.parse(session.window.from) < debut)
    .sort((a, b) => Date.parse(b.window.from) - Date.parse(a.window.from))[0];
}
