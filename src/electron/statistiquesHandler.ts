/**
 * Les statistiques telles que la fenetre les demande : calculees sur la base
 * pour une periode, avec la rotation en cours et les comptes du club.
 *
 * N'importe pas `electron` : la base, le reseau et l'horloge sont passes en
 * argument.
 */

import type { Historique } from "../historique.ts";
import type { ObjectifsArme } from "../reglages.ts";
import { avecMonBilan, lisLesCreneaux, type CreneauDeRotation } from "../rotation.ts";
import type { SessionSummary } from "../sessionList.ts";
import {
  bilanDesSessions,
  calculeLesStatistiques,
  objectifsParSerie,
  type Groupe,
  type ObjectifsDeLaSerie,
  type Statistiques,
} from "../statistiques.ts";
import type { StatinkBattle } from "../statink/types.ts";

/** Periodes proposees, en jours ; `tout` : toute la base. */
export const PERIODES = ["7", "30", "90", "tout"] as const;
export type Periode = (typeof PERIODES)[number];

export function estUnePeriode(valeur: unknown): valeur is Periode {
  return typeof valeur === "string" && (PERIODES as readonly string[]).includes(valeur);
}

export type EcranDesStatistiques = {
  periode: Periode;
  stats: Statistiques;
  objectifs: ObjectifsDeLaSerie[];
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
  litLesHoraires: () => Promise<unknown>;
  litLesDerniers: (compte: string) => Promise<StatinkBattle[]>;
  horloge?: () => number;
}) {
  const horloge = dependances.horloge ?? Date.now;
  let horaires: { lus: number; valeur: Promise<unknown> } | undefined;
  let club: { lus: number; valeur: Promise<CompteDuClub[]> } | undefined;

  function depuis(periode: Periode): number {
    return periode === "tout" ? 0 : Math.floor(horloge() / 1000) - Number(periode) * 24 * 3600;
  }

  async function ecran(periode: Periode): Promise<EcranDesStatistiques> {
    const base = dependances.base();
    const matchs = base.matchs(depuis(periode));
    return {
      periode,
      stats: calculeLesStatistiques(matchs, base.jobs(depuis(periode))),
      objectifs: objectifsParSerie(matchs, dependances.objectifsParArme),
      sessions: bilanDesSessions(await dependances.sessions()),
      matchsGardes: periode === "tout" ? matchs.length : base.matchs().length,
    };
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

  return { ecran, rotation, duClub };
}
