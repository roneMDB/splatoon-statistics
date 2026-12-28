/**
 * Historique des parties envoyees a stat.ink, dans une base SQLite.
 *
 * Deux sources s'y rejoignent, par l'`uuid` du match (celui que s3s calcule et
 * que stat.ink garde tel quel) :
 *
 * - **la veille** : chaque evenement `partie` du pilote (annonce, puis issue de
 *   l'envoi). C'est la seule a connaitre les echecs et leur message ;
 * - **stat.ink** : les derniers matchs du compte, relus regulierement. Ils
 *   ajoutent ce que le cron a envoye hors de l'application, et apportent le
 *   match complet (joueurs compris), garde pour le depliage hors ligne.
 *
 * Les cles (regle, stage, resultat) sont gardees telles quelles et traduites a
 * la lecture : une traduction ajoutee plus tard vaut aussi pour les anciennes
 * parties.
 *
 * `node:sqlite` est inclus dans Node (et donc dans Electron) : aucun module
 * natif a compiler. Il est charge par `createRequire`, que Vite (les tests)
 * ne reecrit pas - un `import` y perdrait son prefixe `node:`.
 */

import { createRequire } from "node:module";
import type { DatabaseSync as BaseSqlite } from "node:sqlite";
import { CHAMPS_DU_CONTEXTE, lisLeContexte, lisLeScore, type ContexteDeManche, type ScoreDeManche } from "./battleDetail.ts";
import { cleDuStageSplatnet, libelleDuLobby, libelleDuMode, libelleDuStage, nomDeLArme } from "./libelles.fr.ts";
import { idDuMatchStatink } from "./statink/client.ts";
import type { StatinkBattle, StatinkSalmon } from "./statink/types.ts";
import { RESULTATS_DU_PILOTE, type PartieDuPilote, type PartieSuivie } from "./veille.ts";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

/** Les chiffres d'une partie, connus une fois son match lu sur stat.ink. */
export type ChiffresDeLaPartie = {
  kill?: number;
  assist?: number;
  death?: number;
  special?: number;
  inked?: number;
  /** Salmon Run : oeufs d'or rapportes, vagues reussies. */
  oeufs?: number;
  vagues?: number;
  /** Salmon Run : niveau de danger, en %. */
  danger?: number;
};

/** Une partie de l'historique, telle que la fenetre l'affiche. */
export type PartieDeLHistorique = Omit<PartieSuivie, "numero" | "id"> & {
  id: string;
  /** D'ou vient la partie : vue partir par la veille, ou relue sur stat.ink. */
  source: "veille" | "statink";
  /** Nom francais du lobby. */
  lobby?: string;
  /** Nom francais de l'arme jouee. */
  arme?: string;
  chiffres?: ChiffresDeLaPartie;
  score?: ScoreDeManche;
  /** Rang, points, puissance... Absent tant que le match n'a pas ete relu, ou sans enjeu. */
  contexte?: ContexteDeManche;
};

/** Ce que la liste peut ne garder. Un champ absent ne filtre pas. */
export type FiltreDeLHistorique = {
  /** Cle stat.ink de la regle (`area`), ou `salmon` pour les Salmon Run. */
  regle?: string;
  resultat?: "victoire" | "defaite";
  /** Seulement les envois rates. */
  echecs?: boolean;
  /** Seulement les parties de ce jour, `AAAA-MM-JJ` en heure locale. */
  jour?: string;
};

export type PageDHistorique = {
  /** Les plus recentes d'abord. */
  parties: PartieDeLHistorique[];
  /** Nombre de parties dans la base. */
  total: number;
  /**
   * La derniere serie, entiere quel que soit `limite` (voir `derniereSerie`),
   * la plus recente d'abord.
   */
  serie: PartieDeLHistorique[];
};

/** Au-dela de cet ecart entre deux parties, la serie est finie. */
export const PAUSE_ENTRE_SERIES_MS = 30 * 60 * 1000;

/** Parties lues au plus pour trouver la derniere serie. */
const SERIE_MAX = 200;

/**
 * La derniere serie : les parties les plus recentes, tant que deux parties
 * voisines ne sont pas separees de plus de `PAUSE_ENTRE_SERIES_MS`. Une partie
 * sans heure (annonce en cours) en fait partie.
 */
export function derniereSerie(parties: readonly PartieDeLHistorique[]): PartieDeLHistorique[] {
  const serie: PartieDeLHistorique[] = [];
  let debutDeLaSuivante: number | undefined;
  for (const partie of parties) {
    if (partie.debut === undefined) {
      serie.push(partie);
      continue;
    }
    const fin = Date.parse(partie.fin ?? partie.debut);
    if (debutDeLaSuivante !== undefined && debutDeLaSuivante - fin > PAUSE_ENTRE_SERIES_MS) break;
    serie.push(partie);
    debutDeLaSuivante = Date.parse(partie.debut);
  }
  return serie;
}

export type Historique = {
  /** Enregistre un evenement `partie` du pilote. Sans `id`, rien n'est garde. */
  enregistreDeLaVeille: (partie: PartieDuPilote) => boolean;
  /** Enregistre des matchs lus sur stat.ink, en une transaction. */
  enregistreDeStatink: (matchs: readonly StatinkBattle[]) => void;
  /** Enregistre des Salmon Run lus sur stat.ink, en une transaction. */
  enregistreLesJobs: (jobs: readonly StatinkSalmon[]) => void;
  /**
   * Les `limite` parties les plus recentes qui passent le filtre. `total` les
   * compte toutes ; la serie ne tient pas compte du filtre.
   */
  liste: (limite: number, filtre?: FiltreDeLHistorique) => PageDHistorique;
  /** Les matchs gardes, du plus ancien au plus recent, commences entre `depuis` et `jusqua` exclu (secondes). */
  matchs: (depuis?: number, jusqua?: number) => StatinkBattle[];
  /** Les Salmon Run gardes, du plus ancien au plus recent, commences entre `depuis` et `jusqua` exclu (secondes). */
  jobs: (depuis?: number, jusqua?: number) => StatinkSalmon[];
  /** Toutes les parties, les plus recentes d'abord : pour l'export. */
  toutes: () => PartieDeLHistorique[];
  /** Le match complet garde pour une page stat.ink, s'il a deja ete lu. */
  match: (url: string) => StatinkBattle | undefined;
  /**
   * Ecrit une copie coherente de la base dans `chemin`, qui ne doit pas
   * exister : la base vit en WAL, copier son fichier tel quel pourrait en
   * perdre les dernieres ecritures.
   */
  exporte: (chemin: string) => void;
  ferme: () => void;
};

/** Version du schema, dans `PRAGMA user_version`. */
const VERSION_DU_SCHEMA = 1;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS parties (
  uuid TEXT PRIMARY KEY,
  nature TEXT NOT NULL,
  debut INTEGER,
  fin INTEGER,
  lobby TEXT,
  regle TEXT,
  regle_nom TEXT,
  stage TEXT,
  stage_nom TEXT,
  resultat TEXT,
  ko INTEGER,
  statut TEXT NOT NULL,
  url TEXT,
  statink_id TEXT,
  message TEXT,
  source TEXT NOT NULL,
  statink TEXT,
  vu_le INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS parties_par_date ON parties (coalesce(debut, vu_le / 1000) DESC);
CREATE INDEX IF NOT EXISTS parties_par_page ON parties (statink_id);
`;

type Ligne = {
  uuid: string;
  nature: string;
  debut: number | null;
  fin: number | null;
  regle: string | null;
  regle_nom: string | null;
  stage: string | null;
  stage_nom: string | null;
  resultat: string | null;
  ko: number | null;
  statut: string;
  url: string | null;
  message: string | null;
  source: string;
  lobby: string | null;
  arme: string | null;
  arme_nom: string | null;
  kill: number | null;
  assist: number | null;
  death: number | null;
  special: number | null;
  inked: number | null;
  oeufs: number | null;
  vagues: number | null;
  danger: number | null;
  /** Les `CHAMPS_DU_CONTEXTE` du match, en JSON. */
  contexte: string;
};

/** Colonnes lues pour la fenetre : celles de la table, et les chiffres du match garde. */
const COLONNES = `
  uuid, nature, debut, fin, regle, regle_nom, stage, stage_nom, resultat, ko, statut, url, message, source, lobby,
  json_extract(statink, '$.weapon.key') AS arme,
  json_extract(statink, '$.weapon.name.en_US') AS arme_nom,
  json_extract(statink, '$.kill') AS kill,
  json_extract(statink, '$.assist') AS assist,
  json_extract(statink, '$.death') AS death,
  json_extract(statink, '$.special') AS special,
  json_extract(statink, '$.inked') AS inked,
  (SELECT json_extract(joueur.value, '$.golden_eggs') FROM json_each(statink, '$.players') AS joueur
    WHERE json_extract(joueur.value, '$.me') = 1) AS oeufs,
  json_extract(statink, '$.clear_waves') AS vagues,
  json_extract(statink, '$.danger_rate') AS danger,
  json_object(${CHAMPS_DU_CONTEXTE.map((champ) => `'${champ}', json_extract(statink, '$.${champ}')`).join(", ")}) AS contexte
`;

const enIso = (secondes: number | null): string | undefined =>
  secondes === null ? undefined : new Date(secondes * 1000).toISOString();

/** Une ligne de la base, traduite pour la fenetre. */
function versLaFenetre(ligne: Ligne): PartieDeLHistorique {
  const nature = ligne.nature === "job" ? "job" : "battle";
  const chiffres = sansIndefinis({
    kill: ligne.kill ?? undefined,
    assist: ligne.assist ?? undefined,
    death: ligne.death ?? undefined,
    special: ligne.special ?? undefined,
    inked: ligne.inked ?? undefined,
    oeufs: ligne.oeufs ?? undefined,
    vagues: ligne.vagues ?? undefined,
    danger: ligne.danger ?? undefined,
  });
  const brut = JSON.parse(ligne.contexte) as Record<string, unknown>;
  const contexte = lisLeContexte(brut);
  const champs = {
    debut: enIso(ligne.debut),
    fin: enIso(ligne.fin),
    stage:
      ligne.stage !== null || ligne.stage_nom !== null
        ? libelleDuStage(ligne.stage ?? undefined, ligne.stage_nom ?? undefined)
        : undefined,
    regle:
      nature === "battle" && (ligne.regle !== null || ligne.regle_nom !== null)
        ? libelleDuMode(ligne.regle ?? undefined, ligne.regle_nom ?? undefined)
        : undefined,
    resultat: ligne.resultat === null ? undefined : RESULTATS_DU_PILOTE[ligne.resultat],
    ko: ligne.ko === null ? undefined : ligne.ko === 1,
    url: ligne.url ?? undefined,
    message: ligne.message ?? undefined,
    lobby: nature === "battle" && ligne.lobby !== null ? libelleDuLobby(ligne.lobby) : undefined,
    arme: ligne.arme !== null ? nomDeLArme(ligne.arme, ligne.arme_nom ?? undefined) : undefined,
    chiffres: Object.keys(chiffres).length > 0 ? chiffres : undefined,
    score: lisLeScore(brut),
    contexte: Object.keys(contexte).length > 0 ? contexte : undefined,
  };
  return {
    nature,
    id: ligne.uuid,
    ...sansIndefinis(champs),
    statut: ligne.statut as PartieDeLHistorique["statut"],
    source: ligne.source === "statink" ? "statink" : "veille",
  };
}

/** Pas de cle a `undefined` : la partie passe par IPC et se compare en JSON. */
function sansIndefinis<T extends Record<string, unknown>>(objet: T): Partial<T> {
  return Object.fromEntries(Object.entries(objet).filter(([, valeur]) => valeur !== undefined)) as Partial<T>;
}

/** Un Salmon Run est reussi quand ses vagues le sont toutes : 3, ou 5 en Extra-Bonus. */
export function jobReussi(job: Pick<StatinkSalmon, "clear_waves" | "eggstra_work">): boolean {
  return (job.clear_waves ?? 0) >= (job.eggstra_work ? 5 : 3);
}

/** Debut du jour `AAAA-MM-JJ` en heure locale, et du lendemain, en secondes. */
function bornesDuJour(jour: string): [number, number] | undefined {
  const trouve = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour);
  if (trouve === null) return undefined;
  const debut = new Date(Number(trouve[1]), Number(trouve[2]) - 1, Number(trouve[3]));
  const lendemain = new Date(debut);
  lendemain.setDate(debut.getDate() + 1);
  return [debut.getTime() / 1000, lendemain.getTime() / 1000];
}

const nomAnglais = (element: { name?: { en_US?: string } } | null | undefined): string | null =>
  element?.name?.en_US ?? null;

/**
 * Ouvre (ou cree) l'historique. `chemin` : un fichier, ou `:memory:` pour les
 * tests.
 */
export function ouvreLHistorique(chemin: string, horloge: () => number = Date.now): Historique {
  const base: BaseSqlite = new DatabaseSync(chemin);
  base.exec("PRAGMA journal_mode = WAL");
  base.exec(SCHEMA);
  base.exec(`PRAGMA user_version = ${VERSION_DU_SCHEMA}`);

  // Une annonce (« envoi ») ne fait pas reculer une partie deja envoyee ; le
  // reste de l'evenement complete ce qu'on savait sans rien effacer, sauf le
  // message, propre a la tentative.
  const depuisLaVeille = base.prepare(`
    INSERT INTO parties (uuid, nature, debut, fin, lobby, regle, stage, resultat, ko, statut, url, statink_id, message, source, vu_le)
    VALUES (:uuid, :nature, :debut, :fin, :lobby, :regle, :stage, :resultat, :ko, :statut, :url, :statink_id, :message, 'veille', :vu_le)
    ON CONFLICT (uuid) DO UPDATE SET
      debut = coalesce(excluded.debut, debut),
      fin = coalesce(excluded.fin, fin),
      lobby = coalesce(excluded.lobby, lobby),
      regle = coalesce(excluded.regle, regle),
      stage = coalesce(excluded.stage, stage),
      resultat = coalesce(excluded.resultat, resultat),
      ko = coalesce(excluded.ko, ko),
      statut = CASE WHEN excluded.statut = 'envoi' AND statut IN ('envoyee', 'deja') THEN statut ELSE excluded.statut END,
      url = coalesce(excluded.url, url),
      statink_id = coalesce(excluded.statink_id, statink_id),
      message = excluded.message
  `);

  // Ce que stat.ink a fait foi : le match y est, il est donc envoye. « deja »
  // reste « deja » (la veille l'a vu renvoyer pour rien).
  const depuisStatink = base.prepare(`
    INSERT INTO parties (uuid, nature, debut, fin, lobby, regle, regle_nom, stage, stage_nom, resultat, ko, statut, url, statink_id, source, statink, vu_le)
    VALUES (:uuid, 'battle', :debut, :fin, :lobby, :regle, :regle_nom, :stage, :stage_nom, :resultat, :ko, 'envoyee', :url, :statink_id, 'statink', :statink, :vu_le)
    ON CONFLICT (uuid) DO UPDATE SET
      debut = coalesce(excluded.debut, debut),
      fin = coalesce(excluded.fin, fin),
      lobby = coalesce(excluded.lobby, lobby),
      regle = coalesce(excluded.regle, regle),
      regle_nom = excluded.regle_nom,
      stage = coalesce(excluded.stage, stage),
      stage_nom = excluded.stage_nom,
      resultat = coalesce(excluded.resultat, resultat),
      ko = coalesce(excluded.ko, ko),
      statut = CASE WHEN statut = 'deja' THEN 'deja' ELSE 'envoyee' END,
      url = excluded.url,
      statink_id = excluded.statink_id,
      message = NULL,
      statink = excluded.statink
  `);

  const ORDRE = "ORDER BY coalesce(debut, vu_le / 1000) DESC, vu_le DESC";
  const plusRecentes = base.prepare(`SELECT ${COLONNES} FROM parties ${ORDRE} LIMIT :limite`);
  const toutesLesLignes = base.prepare(`SELECT ${COLONNES} FROM parties ${ORDRE}`);
  const compte = base.prepare("SELECT count(*) AS total FROM parties");
  // Chaque critere s'efface quand son parametre est NULL : une seule requete
  // pour tous les filtres.
  const CONDITIONS = `
    (:regle IS NULL OR (:regle = 'salmon' AND nature = 'job') OR regle = :regle)
    AND (:resultat IS NULL
      OR (:resultat = 'victoire' AND resultat IN ('win', 'clear'))
      OR (:resultat = 'defaite' AND resultat IN ('lose', 'exempted_lose', 'fail')))
    AND (:echecs IS NULL OR statut = 'echec')
    AND (:jour_debut IS NULL OR (coalesce(debut, vu_le / 1000) >= :jour_debut AND coalesce(debut, vu_le / 1000) < :jour_fin))
  `;
  const filtrees = base.prepare(`SELECT ${COLONNES} FROM parties WHERE ${CONDITIONS} ${ORDRE} LIMIT :limite`);
  const compteFiltre = base.prepare(`SELECT count(*) AS total FROM parties WHERE ${CONDITIONS}`);
  const matchsGardes = base.prepare(
    "SELECT statink FROM parties WHERE nature = 'battle' AND statink IS NOT NULL AND coalesce(debut, 0) >= :depuis " +
      "AND (:jusqua IS NULL OR coalesce(debut, 0) < :jusqua) ORDER BY debut ASC",
  );
  const jobsGardes = base.prepare(
    "SELECT statink FROM parties WHERE nature = 'job' AND statink IS NOT NULL AND coalesce(debut, 0) >= :depuis " +
      "AND (:jusqua IS NULL OR coalesce(debut, 0) < :jusqua) ORDER BY debut ASC",
  );

  // Un Salmon Run relu sur stat.ink : meme regle que pour les matchs.
  const jobDeStatink = base.prepare(`
    INSERT INTO parties (uuid, nature, debut, fin, stage, stage_nom, resultat, statut, url, statink_id, source, statink, vu_le)
    VALUES (:uuid, 'job', :debut, :fin, :stage, :stage_nom, :resultat, 'envoyee', :url, :statink_id, 'statink', :statink, :vu_le)
    ON CONFLICT (uuid) DO UPDATE SET
      nature = 'job',
      debut = coalesce(excluded.debut, debut),
      fin = coalesce(excluded.fin, fin),
      stage = excluded.stage,
      stage_nom = excluded.stage_nom,
      resultat = excluded.resultat,
      statut = CASE WHEN statut = 'deja' THEN 'deja' ELSE 'envoyee' END,
      url = excluded.url,
      statink_id = excluded.statink_id,
      message = NULL,
      statink = excluded.statink
  `);
  const parPage = base.prepare("SELECT statink FROM parties WHERE statink_id = :id AND statink IS NOT NULL");

  function enregistreDeLaVeille(partie: PartieDuPilote): boolean {
    if (partie.id === undefined) return false;
    const stage =
      partie.nature === "battle" && partie.stage !== undefined ? (cleDuStageSplatnet(partie.stage) ?? null) : null;
    depuisLaVeille.run({
      uuid: partie.id,
      nature: partie.nature,
      debut: partie.debut ?? null,
      fin: partie.fin ?? null,
      lobby: partie.lobby ?? null,
      regle: partie.regle ?? null,
      stage,
      resultat: partie.resultat ?? null,
      ko: partie.ko === undefined ? null : partie.ko ? 1 : 0,
      statut: partie.statut,
      url: partie.url ?? null,
      statink_id: partie.url === undefined ? null : (idDuMatchStatink(partie.url) ?? null),
      message: partie.message ?? null,
      vu_le: horloge(),
    });
    return true;
  }

  function enregistreDeStatink(matchs: readonly StatinkBattle[]): void {
    const maintenant = horloge();
    base.exec("BEGIN");
    try {
      for (const match of matchs) {
        if (typeof match.uuid !== "string" || match.uuid === "") continue;
        depuisStatink.run({
          uuid: match.uuid,
          debut: match.start_at?.time ?? null,
          fin: match.end_at?.time ?? null,
          lobby: match.lobby?.key ?? null,
          regle: match.rule?.key ?? null,
          regle_nom: nomAnglais(match.rule),
          stage: match.stage?.key ?? null,
          stage_nom: nomAnglais(match.stage),
          resultat: match.result ?? null,
          ko: match.knockout === null || match.knockout === undefined ? null : match.knockout ? 1 : 0,
          url: match.url,
          statink_id: match.id,
          statink: JSON.stringify(match),
          vu_le: maintenant,
        });
      }
      base.exec("COMMIT");
    } catch (erreur) {
      base.exec("ROLLBACK");
      throw erreur;
    }
  }

  function enregistreLesJobs(jobs: readonly StatinkSalmon[]): void {
    const maintenant = horloge();
    base.exec("BEGIN");
    try {
      for (const job of jobs) {
        if (typeof job.uuid !== "string" || job.uuid === "") continue;
        jobDeStatink.run({
          uuid: job.uuid,
          debut: job.start_at?.time ?? null,
          fin: job.end_at?.time ?? null,
          stage: job.stage?.key ?? null,
          stage_nom: nomAnglais(job.stage),
          resultat: jobReussi(job) ? "clear" : "fail",
          url: job.url,
          statink_id: job.id,
          statink: JSON.stringify(job),
          vu_le: maintenant,
        });
      }
      base.exec("COMMIT");
    } catch (erreur) {
      base.exec("ROLLBACK");
      throw erreur;
    }
  }

  function liste(limite: number, filtre: FiltreDeLHistorique = {}): PageDHistorique {
    const borne = Number.isInteger(limite) && limite > 0 ? limite : 50;
    const lues = (plusRecentes.all({ limite: Math.max(borne, SERIE_MAX) }) as unknown as Ligne[]).map(versLaFenetre);
    const serie = derniereSerie(lues);
    const jour = filtre.jour === undefined ? undefined : bornesDuJour(filtre.jour);
    const parametres = {
      regle: filtre.regle ?? null,
      resultat: filtre.resultat ?? null,
      echecs: filtre.echecs === true ? 1 : null,
      jour_debut: jour?.[0] ?? null,
      jour_fin: jour?.[1] ?? null,
    };
    if (Object.values(parametres).every((valeur) => valeur === null)) {
      const { total } = compte.get() as { total: number };
      return { parties: lues.slice(0, borne), total, serie };
    }
    const parties = (filtrees.all({ ...parametres, limite: borne }) as unknown as Ligne[]).map(versLaFenetre);
    const { total } = compteFiltre.get(parametres) as { total: number };
    return { parties, total, serie };
  }

  const relis = <T>(lignes: unknown[]): T[] =>
    (lignes as { statink: string }[]).map((ligne) => JSON.parse(ligne.statink) as T);

  function match(url: string): StatinkBattle | undefined {
    const id = idDuMatchStatink(url);
    if (id === undefined) return undefined;
    const ligne = parPage.get({ id }) as { statink: string } | undefined;
    return ligne === undefined ? undefined : (JSON.parse(ligne.statink) as StatinkBattle);
  }

  const versUnFichier = base.prepare("VACUUM INTO :chemin");
  function exporte(chemin: string): void {
    versUnFichier.run({ chemin });
  }

  return {
    enregistreDeLaVeille,
    enregistreDeStatink,
    enregistreLesJobs,
    liste,
    matchs: (depuis = 0, jusqua?: number) => relis<StatinkBattle>(matchsGardes.all({ depuis, jusqua: jusqua ?? null })),
    jobs: (depuis = 0, jusqua?: number) => relis<StatinkSalmon>(jobsGardes.all({ depuis, jusqua: jusqua ?? null })),
    toutes: () => (toutesLesLignes.all() as unknown as Ligne[]).map(versLaFenetre),
    match,
    exporte,
    ferme: () => base.close(),
  };
}
