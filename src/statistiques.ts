/**
 * Statistiques sur l'historique : tout se calcule a partir des matchs et des
 * Salmon Run gardes dans la base (`src/historique.ts`), sans reseau.
 *
 * Module pur : il ne lit ni la base ni l'horloge, la periode est passee en
 * argument. Les noms sont traduits ici, la fenetre n'a plus qu'a afficher.
 */

import { maNote } from "./battleDetail.ts";
import { jobReussi, PAUSE_ENTRE_SERIES_MS } from "./historique.ts";
import {
  libelleDeLaMedaille,
  libelleDuLobby,
  libelleDuMode,
  libelleDuStage,
  nomDeLArme,
} from "./libelles.fr.ts";
import type { FacteursDesArmes } from "./notePerf.ts";
import type { ObjectifsArme } from "./reglages.ts";
import { jugeLaManche } from "./report/objectifs.ts";
import type { SessionSummary } from "./sessionList.ts";
import type { KeyedName, StatinkBattle, StatinkSalmon, StatinkTeamMember } from "./statink/types.ts";

/** Moyennes par partie. */
export type Moyennes = { kill: number; assist: number; death: number; special: number; inked: number };

/** Un regroupement de parties : un mode, un stage, une arme... */
export type Groupe = {
  cle: string;
  nom: string;
  parties: number;
  victoires: number;
  defaites: number;
  /** Mes moyennes sur ces parties. */
  moyennes: Moyennes;
  /** Mes speciaux par minute de jeu, sur les parties de duree connue. */
  specialParMinute?: number;
};

export type SerieJouee = {
  /** ISO. */
  debut: string;
  fin: string;
  parties: number;
  victoires: number;
  defaites: number;
  moyennes: Moyennes;
  specialParMinute?: number;
};

export type ArmeAdverse = {
  cle: string;
  nom: string;
  /** Parties ou au moins un adversaire la jouait. */
  parties: number;
  /** Mes victoires dans ces parties. */
  victoires: number;
};

export type Record_ = {
  valeur: number;
  /** ISO. */
  date?: string;
  url: string;
  mode: string;
  stage: string;
};

export type PointDeRang = {
  /** ISO. */
  date: string;
  lobby: string;
  /** « S+5 », « A- »... */
  rang?: string;
  xPower?: number;
};

export type Coequipier = { nom: string; parties: number; victoires: number; defaites: number };

export type GroupeSalmon = {
  cle: string;
  nom: string;
  jobs: number;
  reussis: number;
  vagues: number;
  oeufs: number;
};

export type StatistiquesSalmon = {
  jobs: number;
  reussis: number;
  /** Moyennes par Salmon Run, pour moi. */
  oeufs: number;
  oeufsDEquipe: number;
  sauvetages: number;
  secouru: number;
  boss: number;
  parStage: GroupeSalmon[];
  parArme: GroupeSalmon[];
};

export type Statistiques = {
  /** Premier et dernier match pris en compte, ISO. */
  du?: string;
  au?: string;
  global: Groupe;
  parMode: Groupe[];
  parStage: Groupe[];
  parArme: Groupe[];
  parLobby: Groupe[];
  /** Mode × stage : `cle` vaut `mode|stage`. */
  grille: { modes: { cle: string; nom: string }[]; stages: { cle: string; nom: string }[]; cases: Groupe[] };
  /** Du plus ancien au plus recent. */
  series: SerieJouee[];
  fatigue: {
    /** Selon le rang de la partie dans sa serie : 1 a 5, 6 a 10, au-dela. */
    parRang: Groupe[];
    /** Selon l'heure locale de debut, de 0 a 23, heures jouees seulement. */
    parHeure: Groupe[];
  };
  /** Jour local (`AAAA-MM-JJ`) par jour joue, du plus ancien au plus recent. */
  parJour: Groupe[];
  /** Les plus souvent rencontrees d'abord. */
  armesAdverses: ArmeAdverse[];
  lobby: {
    moi: Moyennes;
    /** Les huit joueurs, moi compris. */
    tous: Moyennes;
    /** Mon rang moyen dans mon equipe (1 = meilleur). */
    rangDansLEquipe?: number;
    /** Speciaux par minute, moi et les huit joueurs, sur les parties de duree connue. */
    specialParMinute?: { moi: number; tous: number };
  };
  issues: {
    victoiresParKo: number;
    defaitesParKo: number;
    /** En secondes. */
    dureeMoyenne?: number;
    /** Ni KO ni ecart de plus de 10 points (5 % en Guerre de Territoire). */
    serrees: { parties: number; victoires: number };
  };
  records: {
    kill?: Record_;
    special?: Record_;
    inked?: Record_;
    assist?: Record_;
    plusLongueSerieDeVictoires: number;
    medailles: { nom: string; nombre: number }[];
  };
  rang: PointDeRang[];
  /** Au moins `COEQUIPIER_MIN` parties ensemble, les plus frequents d'abord. */
  coequipiers: Coequipier[];
  salmon: StatistiquesSalmon;
};

/** Parties ensemble au-dessous desquelles un coequipier est un inconnu du matchmaking. */
export const COEQUIPIER_MIN = 3;

const ZERO: Moyennes = { kill: 0, assist: 0, death: 0, special: 0, inked: 0 };

type Accumulateur = {
  cle: string;
  nom: string;
  parties: number;
  victoires: number;
  defaites: number;
  sommes: Moyennes;
  /** Parties dont mes chiffres sont connus. */
  comptees: number;
  /** Mes speciaux et les secondes jouees, sur les parties de duree connue. */
  minutage: { special: number; secondes: number };
};

const victoire = (match: StatinkBattle) => match.result === "win";
const defaite = (match: StatinkBattle) => match.result === "lose" || (match.result as string) === "exempted_lose";

function nouvelAccumulateur(cle: string, nom: string): Accumulateur {
  return { cle, nom, parties: 0, victoires: 0, defaites: 0, sommes: { ...ZERO }, comptees: 0, minutage: { special: 0, secondes: 0 } };
}

function ajoute(accumulateur: Accumulateur, match: StatinkBattle): void {
  accumulateur.parties += 1;
  if (victoire(match)) accumulateur.victoires += 1;
  if (defaite(match)) accumulateur.defaites += 1;
  const moi = mesChiffres(match);
  if (moi !== undefined) {
    accumulateur.comptees += 1;
    for (const cle of Object.keys(ZERO) as (keyof Moyennes)[]) accumulateur.sommes[cle] += moi[cle];
    const secondes = dureeDe(match);
    if (secondes !== undefined) {
      accumulateur.minutage.special += moi.special;
      accumulateur.minutage.secondes += secondes;
    }
  }
}

/** Duree d'un match en secondes, si ses deux bornes sont connues. */
function dureeDe(match: StatinkBattle): number | undefined {
  const debut = match.start_at?.time;
  const fin = match.end_at?.time;
  return debut !== undefined && fin !== undefined && fin > debut ? fin - debut : undefined;
}

/** Un nombre par minute, au centieme. */
function parMinute(nombre: number, secondes: number): number | undefined {
  return secondes <= 0 ? undefined : Math.round((nombre / (secondes / 60)) * 100) / 100;
}

function moyennesDe(sommes: Moyennes, nombre: number): Moyennes {
  if (nombre === 0) return { ...ZERO };
  const arrondi = (valeur: number) => Math.round((valeur / nombre) * 10) / 10;
  return {
    kill: arrondi(sommes.kill),
    assist: arrondi(sommes.assist),
    death: arrondi(sommes.death),
    special: arrondi(sommes.special),
    inked: Math.round(sommes.inked / nombre),
  };
}

function enGroupe(accumulateur: Accumulateur): Groupe {
  const { cle, nom, parties, victoires, defaites } = accumulateur;
  const specialParMinute = parMinute(accumulateur.minutage.special, accumulateur.minutage.secondes);
  return {
    cle,
    nom,
    parties,
    victoires,
    defaites,
    moyennes: moyennesDe(accumulateur.sommes, accumulateur.comptees),
    ...(specialParMinute !== undefined ? { specialParMinute } : {}),
  };
}

/** Regroupe par une cle ; les groupes les plus joues d'abord. */
export function regroupe(
  matchs: readonly StatinkBattle[],
  cleDe: (match: StatinkBattle) => { cle: string; nom: string } | undefined,
): Groupe[] {
  const groupes = new Map<string, Accumulateur>();
  for (const match of matchs) {
    const quoi = cleDe(match);
    if (quoi === undefined) continue;
    let accumulateur = groupes.get(quoi.cle);
    if (accumulateur === undefined) {
      accumulateur = nouvelAccumulateur(quoi.cle, quoi.nom);
      groupes.set(quoi.cle, accumulateur);
    }
    ajoute(accumulateur, match);
  }
  return [...groupes.values()].map(enGroupe).sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom));
}

/** Mes chiffres d'un match, tels que stat.ink les donne a la racine. */
function mesChiffres(match: StatinkBattle): Moyennes | undefined {
  const nombre = (cle: string): number | undefined => {
    const valeur = match[cle];
    return typeof valeur === "number" ? valeur : undefined;
  };
  const kill = nombre("kill");
  const death = nombre("death");
  if (kill === undefined || death === undefined) return undefined;
  return { kill, assist: nombre("assist") ?? 0, death, special: nombre("special") ?? 0, inked: nombre("inked") ?? 0 };
}

const nomEn = (element: KeyedName | null | undefined) => element?.name?.en_US;

const mode = (match: StatinkBattle) =>
  match.rule === null ? undefined : { cle: match.rule.key, nom: libelleDuMode(match.rule.key, nomEn(match.rule)) };
const stage = (match: StatinkBattle) =>
  match.stage === null ? undefined : { cle: match.stage.key, nom: libelleDuStage(match.stage.key, nomEn(match.stage)) };
const lobby = (match: StatinkBattle) =>
  match.lobby === null ? undefined : { cle: match.lobby.key, nom: libelleDuLobby(match.lobby.key, nomEn(match.lobby)) };

function arme(match: StatinkBattle) {
  const weapon = match["weapon"] as KeyedName | null | undefined;
  return weapon === null || weapon === undefined ? undefined : { cle: weapon.key, nom: nomDeLArme(weapon.key, nomEn(weapon)) };
}

/** Criteres sur les matchs : des cles stat.ink, absentes quand on prend tout. */
export type CriteresDeMatch = { lobby?: string; mode?: string; stage?: string; arme?: string };

/** Ce que chaque critere lit d'un match : sa cle et son nom francais. */
export const CRITERES = { lobby, mode, stage, arme } as const;

/** Les matchs qui repondent a tous les criteres donnes. */
export function filtreLesMatchs(matchs: readonly StatinkBattle[], criteres: CriteresDeMatch): StatinkBattle[] {
  const actifs = (Object.keys(CRITERES) as (keyof CriteresDeMatch)[]).filter((cle) => criteres[cle] !== undefined);
  return matchs.filter((match) => actifs.every((cle) => CRITERES[cle](match)?.cle === criteres[cle]));
}

export type ValeurProposee = { cle: string; nom: string; parties: number };

/** Ce qu'on peut choisir dans chaque critere : les valeurs vues dans `matchs`, par ordre alphabetique. */
export function valeursPresentes(
  matchs: readonly StatinkBattle[],
): Record<"lobbies" | "modes" | "stages" | "armes", ValeurProposee[]> {
  const liste = (cleDe: (match: StatinkBattle) => { cle: string; nom: string } | undefined) => {
    const vues = new Map<string, ValeurProposee>();
    for (const match of matchs) {
      const quoi = cleDe(match);
      if (quoi === undefined) continue;
      const ligne = vues.get(quoi.cle) ?? { ...quoi, parties: 0 };
      ligne.parties += 1;
      vues.set(quoi.cle, ligne);
    }
    return [...vues.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  };
  return { lobbies: liste(lobby), modes: liste(mode), stages: liste(stage), armes: liste(arme) };
}

const debutDe = (match: StatinkBattle) => match.start_at?.time;
const finDe = (match: StatinkBattle) => match.end_at?.time ?? match.start_at?.time;
const enIso = (secondes: number | undefined) => (secondes === undefined ? undefined : new Date(secondes * 1000).toISOString());

/** Decoupe en series : une pause de plus de 30 min entre deux parties en commence une autre. */
export function decoupeEnSeries(matchs: readonly StatinkBattle[]): StatinkBattle[][] {
  const series: StatinkBattle[][] = [];
  let finPrecedente: number | undefined;
  for (const match of matchs) {
    const debut = debutDe(match);
    if (debut === undefined) continue;
    const derniere = series.at(-1);
    if (derniere === undefined || finPrecedente === undefined || (debut - finPrecedente) * 1000 > PAUSE_ENTRE_SERIES_MS) {
      series.push([match]);
    } else {
      derniere.push(match);
    }
    finPrecedente = finDe(match);
  }
  return series;
}

function enSerie(matchs: StatinkBattle[]): SerieJouee {
  const accumulateur = nouvelAccumulateur("", "");
  for (const match of matchs) ajoute(accumulateur, match);
  const groupe = enGroupe(accumulateur);
  return {
    debut: enIso(debutDe(matchs[0] as StatinkBattle)) ?? "",
    fin: enIso(finDe(matchs.at(-1) as StatinkBattle)) ?? "",
    parties: groupe.parties,
    victoires: groupe.victoires,
    defaites: groupe.defaites,
    moyennes: groupe.moyennes,
    ...(groupe.specialParMinute !== undefined ? { specialParMinute: groupe.specialParMinute } : {}),
  };
}

function trancheDeRang(rang: number): { cle: string; nom: string } {
  if (rang <= 5) return { cle: "1", nom: "Parties 1 à 5" };
  if (rang <= 10) return { cle: "2", nom: "Parties 6 à 10" };
  return { cle: "3", nom: "Au-delà de 10" };
}

const joueurs = (match: StatinkBattle): StatinkTeamMember[] => [
  ...(match.our_team_members ?? []),
  ...(match.their_team_members ?? []),
];

function armesAdverses(matchs: readonly StatinkBattle[]): ArmeAdverse[] {
  const armes = new Map<string, ArmeAdverse>();
  for (const match of matchs) {
    const vues = new Set<string>();
    for (const joueur of match.their_team_members ?? []) {
      const weapon = joueur.weapon;
      if (weapon === null || vues.has(weapon.key)) continue;
      vues.add(weapon.key);
      let ligne = armes.get(weapon.key);
      if (ligne === undefined) {
        ligne = { cle: weapon.key, nom: nomDeLArme(weapon.key, nomEn(weapon)), parties: 0, victoires: 0 };
        armes.set(weapon.key, ligne);
      }
      ligne.parties += 1;
      if (victoire(match)) ligne.victoires += 1;
    }
  }
  return [...armes.values()].sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom));
}

function placeDansLeLobby(matchs: readonly StatinkBattle[]): Statistiques["lobby"] {
  const moi = { ...ZERO };
  const tous = { ...ZERO };
  let mesParties = 0;
  let joueursComptes = 0;
  let sommeDesRangs = 0;
  let rangsConnus = 0;
  const minute = { moi: { special: 0, secondes: 0 }, tous: { special: 0, secondes: 0 } };
  for (const match of matchs) {
    const duree = dureeDe(match);
    for (const joueur of joueurs(match)) {
      if (joueur.disconnected || joueur.kill === null || joueur.death === null) continue;
      const chiffres: Moyennes = {
        kill: joueur.kill,
        assist: joueur.assist ?? 0,
        death: joueur.death,
        special: joueur.special ?? 0,
        inked: joueur.inked ?? 0,
      };
      for (const cle of Object.keys(ZERO) as (keyof Moyennes)[]) tous[cle] += chiffres[cle];
      joueursComptes += 1;
      if (duree !== undefined) {
        minute.tous.special += chiffres.special;
        minute.tous.secondes += duree;
        if (joueur.me) {
          minute.moi.special += chiffres.special;
          minute.moi.secondes += duree;
        }
      }
      if (joueur.me) {
        for (const cle of Object.keys(ZERO) as (keyof Moyennes)[]) moi[cle] += chiffres[cle];
        mesParties += 1;
        if (joueur.rank_in_team !== null) {
          sommeDesRangs += joueur.rank_in_team;
          rangsConnus += 1;
        }
      }
    }
  }
  return {
    moi: moyennesDe(moi, mesParties),
    tous: moyennesDe(tous, joueursComptes),
    ...(rangsConnus > 0 ? { rangDansLEquipe: Math.round((sommeDesRangs / rangsConnus) * 10) / 10 } : {}),
    ...(minute.moi.secondes > 0 && minute.tous.secondes > 0
      ? {
          specialParMinute: {
            moi: parMinute(minute.moi.special, minute.moi.secondes) as number,
            tous: parMinute(minute.tous.special, minute.tous.secondes) as number,
          },
        }
      : {}),
  };
}

function serree(match: StatinkBattle): boolean {
  if (match.knockout === true) return false;
  const nombre = (cle: string) => (typeof match[cle] === "number" ? (match[cle] as number) : undefined);
  const nousPct = nombre("our_team_percent");
  const euxPct = nombre("their_team_percent");
  if (nousPct !== undefined && euxPct !== undefined) return Math.abs(nousPct - euxPct) <= 5;
  const nous = nombre("our_team_count");
  const eux = nombre("their_team_count");
  return nous !== undefined && eux !== undefined && Math.abs(nous - eux) <= 10;
}

function issues(matchs: readonly StatinkBattle[]): Statistiques["issues"] {
  let victoiresParKo = 0;
  let defaitesParKo = 0;
  let duree = 0;
  let durees = 0;
  const serrees = { parties: 0, victoires: 0 };
  for (const match of matchs) {
    if (match.knockout === true && victoire(match)) victoiresParKo += 1;
    if (match.knockout === true && defaite(match)) defaitesParKo += 1;
    const debut = match.start_at?.time;
    const fin = match.end_at?.time;
    if (debut !== undefined && fin !== undefined && fin > debut) {
      duree += fin - debut;
      durees += 1;
    }
    if (serree(match)) {
      serrees.parties += 1;
      if (victoire(match)) serrees.victoires += 1;
    }
  }
  return {
    victoiresParKo,
    defaitesParKo,
    ...(durees > 0 ? { dureeMoyenne: Math.round(duree / durees) } : {}),
    serrees,
  };
}

function records(matchs: readonly StatinkBattle[]): Statistiques["records"] {
  const meilleur: Partial<Record<"kill" | "special" | "inked" | "assist", Record_>> = {};
  const medailles = new Map<string, number>();
  let serieEnCours = 0;
  let plusLongue = 0;
  for (const match of matchs) {
    const moi = mesChiffres(match);
    if (moi !== undefined) {
      for (const cle of ["kill", "special", "inked", "assist"] as const) {
        const actuel = meilleur[cle];
        if (actuel === undefined || moi[cle] > actuel.valeur) {
          const date = enIso(debutDe(match));
          meilleur[cle] = {
            valeur: moi[cle],
            ...(date !== undefined ? { date } : {}),
            url: match.url,
            mode: mode(match)?.nom ?? "",
            stage: stage(match)?.nom ?? "",
          };
        }
      }
    }
    serieEnCours = victoire(match) ? serieEnCours + 1 : 0;
    plusLongue = Math.max(plusLongue, serieEnCours);
    const gagnees = match["medals"];
    if (Array.isArray(gagnees)) {
      for (const medaille of gagnees) {
        if (typeof medaille !== "string") continue;
        const nom = libelleDeLaMedaille(medaille);
        medailles.set(nom, (medailles.get(nom) ?? 0) + 1);
      }
    }
  }
  return {
    ...meilleur,
    plusLongueSerieDeVictoires: plusLongue,
    medailles: [...medailles.entries()]
      .map(([nom, nombre]) => ({ nom, nombre }))
      .sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom))
      .slice(0, 10),
  };
}

function rang(matchs: readonly StatinkBattle[]): PointDeRang[] {
  const points: PointDeRang[] = [];
  for (const match of matchs) {
    const date = enIso(debutDe(match));
    if (date === undefined) continue;
    const avant = match["rank_before"] as KeyedName | null | undefined;
    const apres = match["rank_after"] as KeyedName | null | undefined;
    const lettre = apres ?? avant;
    const splus = (apres !== null && apres !== undefined ? match["rank_after_s_plus"] : match["rank_before_s_plus"]) as
      | number
      | null
      | undefined;
    const x = (match["x_power_after"] ?? match["x_power_before"]) as number | null | undefined;
    if ((lettre === null || lettre === undefined) && (x === null || x === undefined)) continue;
    const rangLu =
      lettre === null || lettre === undefined
        ? undefined
        : `${nomEn(lettre) ?? lettre.key.toUpperCase()}${typeof splus === "number" ? splus : ""}`;
    points.push({
      date,
      lobby: lobby(match)?.nom ?? "",
      ...(rangLu !== undefined ? { rang: rangLu } : {}),
      ...(typeof x === "number" ? { xPower: Math.round(x * 10) / 10 } : {}),
    });
  }
  return points;
}

function coequipiers(matchs: readonly StatinkBattle[]): Coequipier[] {
  const parNom = new Map<string, Coequipier>();
  for (const match of matchs) {
    for (const joueur of match.our_team_members ?? []) {
      if (joueur.me || joueur.name === null) continue;
      const nom = joueur.number === null ? joueur.name : `${joueur.name} #${joueur.number}`;
      let ligne = parNom.get(nom);
      if (ligne === undefined) {
        ligne = { nom, parties: 0, victoires: 0, defaites: 0 };
        parNom.set(nom, ligne);
      }
      ligne.parties += 1;
      if (victoire(match)) ligne.victoires += 1;
      if (defaite(match)) ligne.defaites += 1;
    }
  }
  return [...parNom.values()]
    .filter((ligne) => ligne.parties >= COEQUIPIER_MIN)
    .sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom));
}

function salmon(jobs: readonly StatinkSalmon[]): StatistiquesSalmon {
  const parStage = new Map<string, GroupeSalmon>();
  const parArme = new Map<string, GroupeSalmon>();
  const sommes = { oeufs: 0, oeufsDEquipe: 0, sauvetages: 0, secouru: 0, boss: 0 };
  let reussis = 0;
  const range = (table: Map<string, GroupeSalmon>, cle: string, nom: string, job: StatinkSalmon, oeufs: number) => {
    let ligne = table.get(cle);
    if (ligne === undefined) {
      ligne = { cle, nom, jobs: 0, reussis: 0, vagues: 0, oeufs: 0 };
      table.set(cle, ligne);
    }
    ligne.jobs += 1;
    if (jobReussi(job)) ligne.reussis += 1;
    ligne.vagues += job.clear_waves ?? 0;
    ligne.oeufs += oeufs;
  };
  for (const job of jobs) {
    const moi = job.players?.find((joueur) => joueur.me);
    const oeufs = moi?.golden_eggs ?? 0;
    if (jobReussi(job)) reussis += 1;
    sommes.oeufs += oeufs;
    sommes.oeufsDEquipe += job.golden_eggs ?? 0;
    sommes.sauvetages += moi?.rescue ?? 0;
    sommes.secouru += moi?.rescued ?? 0;
    sommes.boss += moi?.defeat_boss ?? 0;
    if (job.stage !== null) range(parStage, job.stage.key, libelleDuStage(job.stage.key, nomEn(job.stage)), job, oeufs);
    const armesJouees = new Set((moi?.weapons ?? []).map((weapon) => weapon.key));
    for (const weapon of moi?.weapons ?? []) {
      if (!armesJouees.delete(weapon.key)) continue;
      range(parArme, weapon.key, nomDeLArme(weapon.key, nomEn(weapon)), job, oeufs);
    }
  }
  const nombre = jobs.length;
  const moyenne = (somme: number) => (nombre === 0 ? 0 : Math.round((somme / nombre) * 10) / 10);
  const moyennesParGroupe = (ligne: GroupeSalmon): GroupeSalmon => ({
    ...ligne,
    vagues: Math.round((ligne.vagues / ligne.jobs) * 10) / 10,
    oeufs: Math.round((ligne.oeufs / ligne.jobs) * 10) / 10,
  });
  const tri = (a: GroupeSalmon, b: GroupeSalmon) => b.jobs - a.jobs || a.nom.localeCompare(b.nom);
  return {
    jobs: nombre,
    reussis,
    oeufs: moyenne(sommes.oeufs),
    oeufsDEquipe: moyenne(sommes.oeufsDEquipe),
    sauvetages: moyenne(sommes.sauvetages),
    secouru: moyenne(sommes.secouru),
    boss: moyenne(sommes.boss),
    parStage: [...parStage.values()].map(moyennesParGroupe).sort(tri),
    parArme: [...parArme.values()].map(moyennesParGroupe).sort(tri),
  };
}

/**
 * Les statistiques de `matchs` et `jobs`, deja bornes a la periode voulue.
 * `heureLocale` rend l'heure d'un instant (secondes) et `jourLocal` son jour
 * (`AAAA-MM-JJ`) : ceux du systeme par defaut, injectables pour les tests.
 */
export function calculeLesStatistiques(
  matchsLus: readonly StatinkBattle[],
  jobs: readonly StatinkSalmon[],
  heureLocale: (secondes: number) => number = (secondes) => new Date(secondes * 1000).getHours(),
  jourLocal: (secondes: number) => string = (secondes) => {
    const date = new Date(secondes * 1000);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  },
): Statistiques {
  const matchs = [...matchsLus].sort((a, b) => (debutDe(a) ?? 0) - (debutDe(b) ?? 0));
  const global = nouvelAccumulateur("tout", "Toutes les parties");
  for (const match of matchs) ajoute(global, match);

  const parMode = regroupe(matchs, mode);
  const parStage = regroupe(matchs, stage);
  const cases = regroupe(matchs, (match) => {
    const m = mode(match);
    const s = stage(match);
    return m === undefined || s === undefined ? undefined : { cle: `${m.cle}|${s.cle}`, nom: `${m.nom} — ${s.nom}` };
  });

  const series = decoupeEnSeries(matchs);
  const rangDansLaSerie = new Map<StatinkBattle, number>();
  for (const serie of series) serie.forEach((match, indice) => rangDansLaSerie.set(match, indice + 1));

  const parRang = regroupe(matchs, (match) => {
    const r = rangDansLaSerie.get(match);
    return r === undefined ? undefined : trancheDeRang(r);
  }).sort((a, b) => a.cle.localeCompare(b.cle));
  const parHeure = regroupe(matchs, (match) => {
    const debut = debutDe(match);
    if (debut === undefined) return undefined;
    const heure = heureLocale(debut);
    return { cle: String(heure).padStart(2, "0"), nom: `${heure} h` };
  }).sort((a, b) => a.cle.localeCompare(b.cle));

  const parJour = regroupe(matchs, (match) => {
    const debut = debutDe(match);
    if (debut === undefined) return undefined;
    const jour = jourLocal(debut);
    return { cle: jour, nom: jour };
  }).sort((a, b) => a.cle.localeCompare(b.cle));

  const premier = matchs[0];
  const dernier = matchs.at(-1);
  const du = premier === undefined ? undefined : enIso(debutDe(premier));
  const au = dernier === undefined ? undefined : enIso(finDe(dernier));
  return {
    ...(du !== undefined ? { du } : {}),
    ...(au !== undefined ? { au } : {}),
    global: enGroupe(global),
    parMode,
    parStage,
    parArme: regroupe(matchs, arme),
    parLobby: regroupe(matchs, lobby),
    grille: {
      modes: parMode.map(({ cle, nom }) => ({ cle, nom })),
      stages: parStage.map(({ cle, nom }) => ({ cle, nom })),
      cases,
    },
    series: series.map(enSerie),
    fatigue: { parRang, parHeure },
    parJour,
    armesAdverses: armesAdverses(matchs),
    lobby: placeDansLeLobby(matchs),
    issues: issues(matchs),
    records: records(matchs),
    rang: rang(matchs),
    coequipiers: coequipiers(matchs),
    salmon: salmon(jobs),
  };
}

/** Une serie confrontee a mes objectifs par arme. */
export type ObjectifsDeLaSerie = {
  /** ISO. */
  debut: string;
  /** Manches jugees : jouees avec une arme qui a des objectifs, et assez longues. */
  jugees: number;
  /** Parmi elles, celles ou toutes les bornes sont tenues. */
  tenues: number;
};

/**
 * Mes objectifs par arme, serie apres serie : la part de manches ou ils sont
 * tous tenus. Les series sans manche jugee sont omises.
 */
export function objectifsParSerie(
  matchsLus: readonly StatinkBattle[],
  objectifsParArme: Readonly<Record<string, ObjectifsArme>>,
): ObjectifsDeLaSerie[] {
  const matchs = [...matchsLus].sort((a, b) => (debutDe(a) ?? 0) - (debutDe(b) ?? 0));
  const lignes: ObjectifsDeLaSerie[] = [];
  for (const serie of decoupeEnSeries(matchs)) {
    let jugees = 0;
    let tenues = 0;
    for (const match of serie) {
      const cle = arme(match)?.cle;
      const objectifs = cle === undefined ? undefined : objectifsParArme[cle];
      const moi = mesChiffres(match);
      if (objectifs === undefined || moi === undefined) continue;
      const debut = match.start_at?.time;
      const fin = match.end_at?.time;
      const jugement = jugeLaManche(objectifs, {
        death: moi.death,
        special: moi.special,
        ...(debut !== undefined && fin !== undefined ? { dureeSecondes: fin - debut } : {}),
        ...(match.rule !== null ? { regle: match.rule.key } : {}),
      });
      if (jugement === undefined) continue;
      jugees += 1;
      if (Object.values(jugement.verdicts).every((tenu) => tenu)) tenues += 1;
    }
    const premier = serie[0];
    if (jugees > 0 && premier !== undefined) lignes.push({ debut: enIso(debutDe(premier)) ?? "", jugees, tenues });
  }
  return lignes;
}

/** Ma note de performance moyenne sur un regroupement de parties. */
export type NoteMoyenne = { cle: string; nom: string; parties: number; note: number };

/** Parties notees au-dessous desquelles une serie n'entre ni dans la courbe de la note, ni dans sa tendance. */
export const SERIE_NOTEE_MIN = 3;

/** Nombre de series de la moyenne glissante de la note. */
export const SERIES_DE_LA_TENDANCE = 10;

/** Une serie sur la courbe de la note. */
export type SerieNotee = {
  /** ISO. */
  debut: string;
  parties: number;
  victoires: number;
  defaites: number;
  note: number;
  /**
   * Note moyenne des 10 dernieres series, celle-ci comprise, chacune pesant
   * son nombre de parties. Absente des neuf premieres.
   */
  tendance?: number;
};

/** Ma note de performance dans le temps ; 1 est la moyenne de l'arme jouee. */
export type SuiviDeLaNote = {
  /** Sur les parties notees de la periode. */
  parties: number;
  moyenne: number;
  /** Du plus ancien au plus recent, sans les series trop courtes. */
  parSerie: SerieNotee[];
  /** Les plus joues d'abord. */
  parArme: NoteMoyenne[];
  parMode: NoteMoyenne[];
};

/** Suit ma note de performance ; `undefined` si aucune partie n'est notee. */
export function suiviDeLaNote(
  matchsLus: readonly StatinkBattle[],
  facteurs: FacteursDesArmes,
): SuiviDeLaNote | undefined {
  const matchs = [...matchsLus].sort((a, b) => (debutDe(a) ?? 0) - (debutDe(b) ?? 0));
  const notes = new Map<StatinkBattle, number>();
  for (const match of matchs) {
    const note = maNote(match, facteurs);
    if (note !== undefined) notes.set(match, note);
  }
  if (notes.size === 0) return undefined;
  const moyenne = (valeurs: readonly number[]) => valeurs.reduce((somme, valeur) => somme + valeur, 0) / valeurs.length;

  const regroupeLesNotes = (cleDe: (match: StatinkBattle) => { cle: string; nom: string } | undefined): NoteMoyenne[] => {
    const groupes = new Map<string, { nom: string; notes: number[] }>();
    for (const [match, note] of notes) {
      const quoi = cleDe(match);
      if (quoi === undefined) continue;
      const groupe = groupes.get(quoi.cle) ?? { nom: quoi.nom, notes: [] };
      groupe.notes.push(note);
      groupes.set(quoi.cle, groupe);
    }
    return [...groupes]
      .map(([cle, groupe]) => ({ cle, nom: groupe.nom, parties: groupe.notes.length, note: moyenne(groupe.notes) }))
      .sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom));
  };

  const parSerie = decoupeEnSeries(matchs).flatMap((serie): SerieNotee[] => {
    const notees = serie.filter((match) => notes.has(match));
    const premier = serie[0];
    if (premier === undefined || notees.length < SERIE_NOTEE_MIN) return [];
    return [{
      debut: enIso(debutDe(premier)) ?? "",
      parties: notees.length,
      victoires: notees.filter(victoire).length,
      defaites: notees.filter(defaite).length,
      note: moyenne(notees.map((match) => notes.get(match) as number)),
    }];
  });
  parSerie.forEach((serie, rang) => {
    const fenetre = parSerie.slice(Math.max(0, rang + 1 - SERIES_DE_LA_TENDANCE), rang + 1);
    if (fenetre.length < SERIES_DE_LA_TENDANCE) return;
    const parties = fenetre.reduce((somme, s) => somme + s.parties, 0);
    serie.tendance = fenetre.reduce((somme, s) => somme + s.note * s.parties, 0) / parties;
  });
  return {
    parties: notes.size,
    moyenne: moyenne([...notes.values()]),
    parSerie,
    parArme: regroupeLesNotes(arme),
    parMode: regroupeLesNotes(mode),
  };
}

export type BilanContreUneEquipe = { nom: string; sessions: number; victoires: number; defaites: number };

export type RessentiDeSession = {
  /** ISO, debut de la fenetre. */
  date: string;
  nom?: string;
  type?: string;
  ressenti: string;
  victoires: number;
  defaites: number;
};

/**
 * Ce que disent les sessions enregistrees : le bilan contre chaque equipe
 * adverse nommee (scrims, competitions), et le ressenti saisi face au
 * resultat, du plus recent au plus ancien.
 */
export function bilanDesSessions(sessions: readonly SessionSummary[]): {
  equipesAdverses: BilanContreUneEquipe[];
  ressentis: RessentiDeSession[];
} {
  const equipes = new Map<string, BilanContreUneEquipe>();
  const ressentis: RessentiDeSession[] = [];
  for (const session of sessions) {
    const adverse = session.nomEquipeAdverse?.trim();
    if (adverse !== undefined && adverse !== "") {
      // « Les Poulpes » et « les poulpes » sont la meme equipe.
      const cle = adverse.toLocaleLowerCase("fr");
      let ligne = equipes.get(cle);
      if (ligne === undefined) {
        ligne = { nom: adverse, sessions: 0, victoires: 0, defaites: 0 };
        equipes.set(cle, ligne);
      }
      ligne.sessions += 1;
      ligne.victoires += session.results.win;
      ligne.defaites += session.results.lose;
    }
    const ressenti = session.ressenti?.trim();
    if (ressenti !== undefined && ressenti !== "") {
      ressentis.push({
        date: session.window.from,
        ...(session.name !== undefined ? { nom: session.name } : {}),
        ...(session.type !== undefined ? { type: session.type } : {}),
        ressenti,
        victoires: session.results.win,
        defaites: session.results.lose,
      });
    }
  }
  return {
    equipesAdverses: [...equipes.values()].sort((a, b) => b.sessions - a.sessions || a.nom.localeCompare(b.nom)),
    ressentis: ressentis.sort((a, b) => b.date.localeCompare(a.date)),
  };
}
