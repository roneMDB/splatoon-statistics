/**
 * Les statistiques telles que la fenetre les demande : calculees sur la base
 * pour une periode, avec la rotation en cours et les comptes du club.
 *
 * N'importe pas `electron` : la base, le reseau et l'horloge sont passes en
 * argument.
 */

import { bilanDesMaps, type BilanDeMap, type Lieu } from "../bilanDesMaps.ts";
import type { Historique } from "../historique.ts";
import type { FacteursDesArmes } from "../notePerf.ts";
import type { ObjectifsArme } from "../reglages.ts";
import { avecMonBilan, lisLesCreneaux, type CreneauDeRotation } from "../rotation.ts";
import { JOURS_D_HABITUDE, resumeLaDerniereSerie, type ResumeDeSerie } from "../serie.ts";
import type { SessionSummary } from "../sessionList.ts";
import {
  bilanDesSessions,
  calculeLesStatistiques,
  filtreLesMatchs,
  objectifsParSerie,
  suiviDeLaNote,
  valeursPresentes,
  type Groupe,
  type ObjectifsDeLaSerie,
  type Statistiques,
  type SuiviDeLaNote,
} from "../statistiques.ts";
import type { StatinkBattle, StatinkSalmon } from "../statink/types.ts";

/**
 * Periodes proposees : `jour` depuis minuit (heure locale), un nombre de
 * jours, `tout` : toute la base.
 */
export const PERIODES = ["jour", "7", "30", "90", "tout"] as const;
/** Une periode proposee, ou deux bornes choisies (ms, `au` exclu). */
export type Periode = (typeof PERIODES)[number] | { du: number; au: number };

export function estUnePeriode(valeur: unknown): valeur is Periode {
  if (typeof valeur === "string") return (PERIODES as readonly string[]).includes(valeur);
  if (typeof valeur !== "object" || valeur === null) return false;
  const { du, au } = valeur as Record<string, unknown>;
  return typeof du === "number" && typeof au === "number" && Number.isFinite(du) && Number.isFinite(au) && du < au;
}

/** Les bornes d'une periode, en secondes ; `jusqua` absent : jusqu'a maintenant. */
export function bornesDe(periode: Periode, maintenant: number): { depuis: number; jusqua?: number } {
  if (typeof periode === "object") return { depuis: Math.floor(periode.du / 1000), jusqua: Math.ceil(periode.au / 1000) };
  if (periode === "tout") return { depuis: 0 };
  if (periode === "jour") {
    const minuit = new Date(maintenant);
    minuit.setHours(0, 0, 0, 0);
    return { depuis: Math.floor(minuit.getTime() / 1000) };
  }
  return { depuis: Math.floor(maintenant / 1000) - Number(periode) * 24 * 3600 };
}

/**
 * Le type de partie : un lobby (`lobby:xmatch`), un type de session
 * enregistree (`session:scrim`, les matchs joues dans sa fenetre), ou
 * `salmon` pour les seuls Salmon Run.
 */
export type TypeDePartie = `lobby:${string}` | `session:${string}` | "salmon";

/** Ce que la fenetre filtre. Un critere absent : tout. */
export type Filtres = {
  periode: Periode;
  type?: TypeDePartie;
  mode?: string;
  stage?: string;
  arme?: string;
};

const CLE = /^[\w.-]{1,64}$/;

function estUnType(valeur: unknown): valeur is TypeDePartie {
  if (valeur === "salmon") return true;
  if (typeof valeur !== "string") return false;
  const [genre, cle, ...reste] = valeur.split(":");
  return reste.length === 0 && (genre === "lobby" || genre === "session") && cle !== undefined && CLE.test(cle);
}

/** Les filtres envoyes par la fenetre ; ce qui ne se lit pas est ignore (30 jours, tout le reste). */
export function lisLesFiltres(valeur: unknown): Filtres {
  const brut = typeof valeur === "object" && valeur !== null ? (valeur as Record<string, unknown>) : {};
  const filtres: Filtres = { periode: estUnePeriode(brut["periode"]) ? brut["periode"] : "30" };
  if (estUnType(brut["type"])) filtres.type = brut["type"];
  for (const cle of ["mode", "stage", "arme"] as const) {
    const lue = brut[cle];
    if (typeof lue === "string" && CLE.test(lue)) filtres[cle] = lue;
  }
  return filtres;
}

export type Proposition = { cle: string; nom: string; parties: number };

/** Ce que chaque filtre propose, d'apres toute la base et les sessions enregistrees. */
export type ChoixDesFiltres = {
  types: { groupe: string; valeurs: Proposition[] }[];
  modes: Proposition[];
  stages: Proposition[];
  armes: Proposition[];
};

/**
 * Les matchs des sessions du type donne : ceux que la session a gardes (une
 * session ne prend que son lobby, et peut avoir ete retouchee), ou a defaut
 * ceux joues dans sa fenetre.
 */
function dansLesSessions(matchs: readonly StatinkBattle[], sessions: readonly SessionSummary[], type: string): StatinkBattle[] {
  const uuids = new Set<string>();
  const fenetres: { du: number; au: number }[] = [];
  for (const session of sessions) {
    if (session.type !== type) continue;
    if (session.matchs !== undefined) for (const uuid of session.matchs) uuids.add(uuid);
    else fenetres.push({ du: Date.parse(session.window.from) / 1000, au: Date.parse(session.window.to) / 1000 });
  }
  return matchs.filter((match) => {
    if (uuids.has(match.uuid)) return true;
    const debut = match.start_at?.time;
    return debut !== undefined && fenetres.some(({ du, au }) => debut >= du && debut <= au);
  });
}

/** Applique les filtres aux matchs et aux Salmon Run d'une periode. */
export function appliqueLesFiltres(
  matchs: readonly StatinkBattle[],
  jobs: readonly StatinkSalmon[],
  filtres: Filtres,
  sessions: readonly SessionSummary[],
): { matchs: StatinkBattle[]; jobs: StatinkSalmon[] } {
  const { type, mode, stage, arme } = filtres;
  if (type === "salmon") return { matchs: [], jobs: [...jobs] };
  const lobby = type?.startsWith("lobby:") ? type.slice("lobby:".length) : undefined;
  let retenus = filtreLesMatchs(matchs, {
    ...(lobby !== undefined ? { lobby } : {}),
    ...(mode !== undefined ? { mode } : {}),
    ...(stage !== undefined ? { stage } : {}),
    ...(arme !== undefined ? { arme } : {}),
  });
  if (type?.startsWith("session:")) retenus = dansLesSessions(retenus, sessions, type.slice("session:".length));
  // Un critere de match ecarte les Salmon Run, qui n'en ont ni lobby ni mode.
  const sansCritere = type === undefined && mode === undefined && stage === undefined && arme === undefined;
  return { matchs: retenus, jobs: sansCritere ? [...jobs] : [] };
}

function choixDesFiltres(
  matchs: readonly StatinkBattle[],
  jobs: number,
  sessions: readonly SessionSummary[],
): ChoixDesFiltres {
  const { lobbies, modes, stages, armes } = valeursPresentes(matchs);
  const typesDeSession = new Map<string, Proposition>();
  for (const session of sessions) {
    if (session.type === undefined) continue;
    const ligne = typesDeSession.get(session.type) ?? { cle: `session:${session.type}`, nom: `Session ${session.type}`, parties: 0 };
    ligne.parties += session.battleCount;
    typesDeSession.set(session.type, ligne);
  }
  const types: ChoixDesFiltres["types"] = [
    { groupe: "En ligne", valeurs: lobbies.map((l) => ({ ...l, cle: `lobby:${l.cle}` })) },
    { groupe: "Sessions enregistrées", valeurs: [...typesDeSession.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr")) },
    { groupe: "Salmon Run", valeurs: jobs > 0 ? [{ cle: "salmon", nom: "Salmon Run", parties: jobs }] : [] },
  ];
  return { types: types.filter((t) => t.valeurs.length > 0), modes, stages, armes };
}

export type EcranDesStatistiques = {
  filtres: Filtres;
  choix: ChoixDesFiltres;
  stats: Statistiques;
  objectifs: ObjectifsDeLaSerie[];
  /** Absent sans facteurs d'arme, ou sans partie notee. */
  note?: SuiviDeLaNote;
  sessions: ReturnType<typeof bilanDesSessions>;
  /** Matchs dans la base, toutes periodes confondues. */
  matchsGardes: number;
};

export type CompteDuClub = {
  compte: string;
  /** Sur ses 100 derniers matchs. */
  global?: Groupe;
  modePrefere?: string;
  armePreferee?: string;
  erreur?: string;
};

/** La rotation et les comptes du club se relisent au plus a cet intervalle. */
export const DUREE_DU_CACHE_MS = 10 * 60 * 1000;

export function creeLeGestionnaireDeStatistiques(dependances: {
  base: () => Historique;
  sessions: () => Promise<readonly SessionSummary[]>;
  objectifsParArme: Readonly<Record<string, ObjectifsArme>>;
  comptesDuClub: readonly string[];
  /** Facteurs d'arme de la note de performance ; absents, rien n'est note. */
  facteurs?: () => Promise<FacteursDesArmes | undefined>;
  litLesHoraires: () => Promise<unknown>;
  litLesDerniers: (compte: string) => Promise<StatinkBattle[]>;
  horloge?: () => number;
}) {
  const horloge = dependances.horloge ?? Date.now;
  let horaires: { lus: number; valeur: Promise<unknown> } | undefined;
  let club: { lus: number; valeur: Promise<CompteDuClub[]> } | undefined;

  async function ecran(filtres: Filtres): Promise<EcranDesStatistiques> {
    const base = dependances.base();
    const sessions = await dependances.sessions();
    const { depuis, jusqua } = bornesDe(filtres.periode, horloge());
    const { matchs, jobs } = appliqueLesFiltres(base.matchs(depuis, jusqua), base.jobs(depuis, jusqua), filtres, sessions);
    const tous = base.matchs();
    const facteurs = await dependances.facteurs?.();
    const note = facteurs === undefined ? undefined : suiviDeLaNote(matchs, facteurs);
    const typeDeSession = filtres.type?.startsWith("session:") ? filtres.type.slice("session:".length) : undefined;
    return {
      filtres,
      choix: choixDesFiltres(tous, base.jobs().length, sessions),
      stats: calculeLesStatistiques(matchs, jobs),
      objectifs: objectifsParSerie(matchs, dependances.objectifsParArme),
      ...(note !== undefined ? { note } : {}),
      sessions: bilanDesSessions(typeDeSession === undefined ? sessions : sessions.filter((s) => s.type === typeDeSession)),
      matchsGardes: tous.length,
    };
  }

  /** Le suivi de la note seul : la carte choisit sa periode sans recalculer tout l'ecran. */
  async function note(filtres: Filtres): Promise<SuiviDeLaNote | undefined> {
    const facteurs = await dependances.facteurs?.();
    if (facteurs === undefined) return undefined;
    const sessions = await dependances.sessions();
    const { depuis, jusqua } = bornesDe(filtres.periode, horloge());
    const { matchs } = appliqueLesFiltres(dependances.base().matchs(depuis, jusqua), [], filtres, sessions);
    return suiviDeLaNote(matchs, facteurs);
  }

  /** La derniere serie, comparee aux jours qui la precedent ; `undefined` sans partie recente. */
  async function serie(): Promise<ResumeDeSerie | undefined> {
    const facteurs = await dependances.facteurs?.();
    // Deux fois les jours d'habitude : une serie d'il y a quelques semaines garde les siens.
    const depuis = Math.floor(horloge() / 1000) - 2 * JOURS_D_HABITUDE * 86_400;
    return resumeLaDerniereSerie(dependances.base().matchs(depuis), facteurs, horloge());
  }

  /** Les creneaux en cours et suivants, avec mon bilan sur toute la base. */
  async function rotation(): Promise<CreneauDeRotation[]> {
    if (horaires === undefined || horloge() - horaires.lus >= DUREE_DU_CACHE_MS) {
      const valeur = dependances.litLesHoraires();
      horaires = { lus: horloge(), valeur };
      // Un echec n'est pas garde : la prochaine demande relit.
      valeur.catch(() => {
        horaires = undefined;
      });
    }
    const lus = (await horaires.valeur) as Parameters<typeof lisLesCreneaux>[0];
    const base = dependances.base();
    return avecMonBilan(lisLesCreneaux(lus, horloge()), calculeLesStatistiques(base.matchs(), []));
  }

  /** Mon bilan sur chaque map, sur toute la base. */
  async function maps(lieu: Lieu): Promise<Record<string, BilanDeMap>> {
    return bilanDesMaps(dependances.base().matchs(), lieu, await dependances.facteurs?.());
  }

  async function lisLeClub(): Promise<CompteDuClub[]> {
    const comptes: CompteDuClub[] = [];
    // L'un apres l'autre : stat.ink n'aime pas les rafales.
    for (const compte of dependances.comptesDuClub) {
      try {
        const stats = calculeLesStatistiques(await dependances.litLesDerniers(compte), []);
        comptes.push({
          compte,
          global: stats.global,
          ...(stats.parMode[0] !== undefined ? { modePrefere: stats.parMode[0].nom } : {}),
          ...(stats.parArme[0] !== undefined ? { armePreferee: stats.parArme[0].nom } : {}),
        });
      } catch (erreur) {
        comptes.push({ compte, erreur: erreur instanceof Error ? erreur.message : String(erreur) });
      }
    }
    return comptes;
  }

  /** Les comptes du club sur leurs 100 derniers matchs. `force` relit sans attendre le cache. */
  function duClub(force = false): Promise<CompteDuClub[]> {
    if (force || club === undefined || horloge() - club.lus >= DUREE_DU_CACHE_MS) {
      club = { lus: horloge(), valeur: lisLeClub() };
    }
    return club.valeur;
  }

  return { ecran, note, serie, rotation, maps, duClub };
}
