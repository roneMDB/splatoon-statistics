/**
 * La derniere serie de matchs, comparee a mes habitudes : son resume, et
 * l'alerte de fatigue quand elle tourne mal.
 *
 * Module pur : les matchs, les facteurs d'arme et l'heure sont passes en
 * argument.
 */

import { maNote } from "./battleDetail.ts";
import { PAUSE_ENTRE_SERIES_MS } from "./historique.ts";
import { libelleDuMode, libelleDuResultat, libelleDuStage } from "./libelles.fr.ts";
import type { FacteursDesArmes } from "./notePerf.ts";
import { calculeLesStatistiques, decoupeEnSeries, type Groupe } from "./statistiques.ts";
import type { StatinkBattle } from "./statink/types.ts";

/** Les habitudes se lisent sur les jours qui precedent la serie. */
export const JOURS_D_HABITUDE = 30;

/** Parties au-dessous desquelles on ne parle pas d'habitude. */
export const HABITUDE_MIN = 20;

/*
 * Regle de l'alerte, choisie le 28/12/2026 sur 1 506 parties (125 series de 5
 * parties ou plus) : elle sonnait dans une serie sur trois, dont la suite etait
 * gagnee a 40 % contre 47 % en general. Trois defaites de suite, seules,
 * auraient sonne dans plus d'une serie sur deux.
 */
const FENETRE = 5;
const PARTIES_MIN = 6;
const DEFAITES_MIN = 3;
const BAISSE = 0.9;

export type AlerteDeFatigue = {
  /** Nombre de parties regardees, les dernieres de la serie. */
  parties: number;
  victoires: number;
  defaites: number;
  note: number;
  noteHabituelle: number;
};

export type PartieMarquante = { note: number; debut: string; mode: string; stage: string; resultat: string };

export type ResumeDeSerie = {
  /** ISO. */
  debut: string;
  fin: string;
  /** Vrai apres 30 minutes sans partie. */
  terminee: boolean;
  global: Groupe;
  parMode: Groupe[];
  note?: number;
  meilleure?: PartieMarquante;
  moinsBonne?: PartieMarquante;
  /** Mes parties des 30 jours d'avant, s'il y en a assez. */
  habitude?: { global: Groupe; note?: number };
  /** Seulement pendant la serie. */
  fatigue?: AlerteDeFatigue;
};

const perdue = (match: StatinkBattle) => match.result === "lose" || (match.result as string) === "exempted_lose";

function moyenne(notes: readonly (number | undefined)[]): number | undefined {
  const connues = notes.filter((note) => note !== undefined);
  return connues.length === 0 ? undefined : connues.reduce((somme, note) => somme + note, 0) / connues.length;
}

function alerteDeFatigue(
  serie: readonly StatinkBattle[],
  notes: readonly (number | undefined)[],
  noteHabituelle: number | undefined,
): AlerteDeFatigue | undefined {
  if (serie.length < PARTIES_MIN || noteHabituelle === undefined) return undefined;
  // En match prive, on joue avec son equipe : ce n'est pas le moment de s'arreter.
  if (serie.at(-1)?.lobby?.key === "private") return undefined;
  const dernieres = serie.slice(-FENETRE);
  const notesConnues = notes.slice(-FENETRE);
  if (notesConnues.some((note) => note === undefined)) return undefined;
  const note = moyenne(notesConnues) as number;
  const defaites = dernieres.filter(perdue).length;
  if (defaites < DEFAITES_MIN || note >= noteHabituelle * BAISSE) return undefined;
  const victoires = dernieres.filter((match) => match.result === "win").length;
  return { parties: FENETRE, victoires, defaites, note, noteHabituelle };
}

/** Resume la derniere serie de `matchs` ; `undefined` s'il n'y en a aucune. */
export function resumeLaDerniereSerie(
  matchs: readonly StatinkBattle[],
  facteurs: FacteursDesArmes | undefined,
  maintenant: number,
): ResumeDeSerie | undefined {
  const tries = [...matchs].sort((a, b) => (a.start_at?.time ?? 0) - (b.start_at?.time ?? 0));
  const serie = decoupeEnSeries(tries).at(-1);
  const premier = serie?.[0]?.start_at?.time;
  const dernier = serie?.at(-1);
  if (serie === undefined || premier === undefined || dernier === undefined) return undefined;
  const fin = dernier.end_at?.time ?? dernier.start_at?.time ?? premier;

  const noteDe = (match: StatinkBattle) => (facteurs === undefined ? undefined : maNote(match, facteurs));
  const notes = serie.map(noteDe);
  const note = moyenne(notes);

  const avant = tries.filter(({ start_at }) => {
    const debut = start_at?.time;
    return debut !== undefined && debut < premier && debut >= premier - JOURS_D_HABITUDE * 86_400;
  });
  const noteHabituelle = avant.length < HABITUDE_MIN ? undefined : moyenne(avant.map(noteDe));

  const marquantes = serie
    .map((match, rang) => ({ match, note: notes[rang] }))
    .filter((partie): partie is { match: StatinkBattle; note: number } => partie.note !== undefined)
    .sort((a, b) => b.note - a.note);
  const enMarquante = ({ match, note: valeur }: { match: StatinkBattle; note: number }): PartieMarquante => ({
    note: valeur,
    debut: new Date((match.start_at?.time ?? 0) * 1000).toISOString(),
    mode: libelleDuMode(match.rule?.key, match.rule?.name?.en_US),
    stage: libelleDuStage(match.stage?.key, match.stage?.name?.en_US),
    resultat: libelleDuResultat(match.result ?? undefined),
  });
  const meilleure = marquantes[0];
  const moinsBonne = marquantes.length > 1 ? marquantes.at(-1) : undefined;

  const { global, parMode } = calculeLesStatistiques(serie, []);
  const terminee = maintenant - fin * 1000 > PAUSE_ENTRE_SERIES_MS;
  const fatigue = terminee ? undefined : alerteDeFatigue(serie, notes, noteHabituelle);
  return {
    debut: new Date(premier * 1000).toISOString(),
    fin: new Date(fin * 1000).toISOString(),
    terminee,
    global,
    parMode,
    ...(note !== undefined ? { note } : {}),
    ...(meilleure !== undefined ? { meilleure: enMarquante(meilleure) } : {}),
    ...(moinsBonne !== undefined ? { moinsBonne: enMarquante(moinsBonne) } : {}),
    ...(avant.length >= HABITUDE_MIN
      ? {
          habitude: {
            global: calculeLesStatistiques(avant, []).global,
            ...(noteHabituelle !== undefined ? { note: noteHabituelle } : {}),
          },
        }
      : {}),
    ...(fatigue !== undefined ? { fatigue } : {}),
  };
}
