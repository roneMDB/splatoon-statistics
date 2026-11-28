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
import { cleDuStageSplatnet, libelleDuMode, libelleDuStage } from "./libelles.fr.ts";
import { idDuMatchStatink } from "./statink/client.ts";
import type { StatinkBattle } from "./statink/types.ts";
import { RESULTATS_DU_PILOTE, type PartieDuPilote, type PartieSuivie } from "./veille.ts";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

/** Une partie de l'historique, telle que la fenetre l'affiche. */
export type PartieDeLHistorique = Omit<PartieSuivie, "numero" | "id"> & {
  id: string;
  /** D'ou vient la partie : vue partir par la veille, ou relue sur stat.ink. */
  source: "veille" | "statink";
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
  /** Les `limite` parties les plus recentes. */
  liste: (limite: number) => PageDHistorique;
  /** Le match complet garde pour une page stat.ink, s'il a deja ete lu. */
  match: (url: string) => StatinkBattle | undefined;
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
};

const enIso = (secondes: number | null): string | undefined =>
  secondes === null ? undefined : new Date(secondes * 1000).toISOString();

/** Une ligne de la base, traduite pour la fenetre. */
function versLaFenetre(ligne: Ligne): PartieDeLHistorique {
  const nature = ligne.nature === "job" ? "job" : "battle";
  const champs = {
    debut: enIso(ligne.debut),
    fin: enIso(ligne.fin),
    stage:
      nature === "battle" && (ligne.stage !== null || ligne.stage_nom !== null)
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
  };
  // Pas de cle a `undefined` : la partie passe par IPC et se compare en JSON.
  const definis = Object.fromEntries(Object.entries(champs).filter(([, valeur]) => valeur !== undefined));
  return {
    nature,
    id: ligne.uuid,
    ...definis,
    statut: ligne.statut as PartieDeLHistorique["statut"],
    source: ligne.source === "statink" ? "statink" : "veille",
  };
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

  const plusRecentes = base.prepare(`
    SELECT uuid, nature, debut, fin, regle, regle_nom, stage, stage_nom, resultat, ko, statut, url, message, source
    FROM parties ORDER BY coalesce(debut, vu_le / 1000) DESC, vu_le DESC LIMIT :limite
  `);
  const compte = base.prepare("SELECT count(*) AS total FROM parties");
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

  function liste(limite: number): PageDHistorique {
    const borne = Number.isInteger(limite) && limite > 0 ? limite : 50;
    const lues = (plusRecentes.all({ limite: Math.max(borne, SERIE_MAX) }) as unknown as Ligne[]).map(versLaFenetre);
    const { total } = compte.get() as { total: number };
    return { parties: lues.slice(0, borne), total, serie: derniereSerie(lues) };
  }

  function match(url: string): StatinkBattle | undefined {
    const id = idDuMatchStatink(url);
    if (id === undefined) return undefined;
    const ligne = parPage.get({ id }) as { statink: string } | undefined;
    return ligne === undefined ? undefined : (JSON.parse(ligne.statink) as StatinkBattle);
  }

  return { enregistreDeLaVeille, enregistreDeStatink, liste, match, ferme: () => base.close() };
}
