/**
 * Ce qui se passe seul autour de la veille, sur minuterie :
 *
 * - **fin de serie** : une pause de `finDeSerieMs` apres la derniere partie
 *   vue clot la serie (la meme regle que l'historique) ;
 * - **arret apres inactivite** : la veille s'arrete apres `arretApresMs` sans
 *   partie nouvelle (0 : jamais) ;
 * - **demarrage a heure fixe** : la veille part chaque jour a
 *   `heureDeDemarrage` (`HH:MM`, vide : jamais) si l'application est ouverte.
 *
 * N'importe pas `electron` ; les minuteries et l'horloge sont injectables.
 */

import type { PartieDuPilote } from "../veille.ts";

type Poignee = unknown;

/** Le prochain `HH:MM` local apres `maintenant` (ms), en ms. */
export function prochaineEcheance(heure: string, maintenant: number): number | undefined {
  const trouve = /^(\d{2}):(\d{2})$/.exec(heure);
  if (trouve === null) return undefined;
  const echeance = new Date(maintenant);
  echeance.setHours(Number(trouve[1]), Number(trouve[2]), 0, 0);
  if (echeance.getTime() <= maintenant) echeance.setDate(echeance.getDate() + 1);
  return echeance.getTime();
}

export type Automatismes = {
  /**
   * La veille a vu une partie. Toute issue compte, « deja » et « echec »
   * compris : la partie a ete jouee, quoi qu'en dise stat.ink. L'annonce
   * (« envoi ») ne compte pas, son issue la suit.
   */
  surPartie: (statut: PartieDuPilote["statut"]) => void;
  surVeilleDemarree: () => void;
  surVeilleArretee: () => void;
  /** Annule toutes les minuteries. */
  arrete: () => void;
};

export function creeLesAutomatismes(dependances: {
  finDeSerieMs: number;
  arretApresMs: number;
  heureDeDemarrage: string;
  veilleEnCours: () => boolean;
  demarreLaVeille: () => void;
  arreteLaVeille: () => void;
  onFinDeSerie: () => void;
  /** La veille vient d'etre arretee faute de partie. */
  onArretAutomatique: () => void;
  horloge?: () => number;
  programme?: (action: () => void, ms: number) => Poignee;
  annule?: (poignee: Poignee) => void;
}): Automatismes {
  const horloge = dependances.horloge ?? Date.now;
  const programme = dependances.programme ?? ((action, ms) => setTimeout(action, ms));
  const annule = dependances.annule ?? ((poignee) => clearTimeout(poignee as ReturnType<typeof setTimeout>));

  let finDeSerie: Poignee | undefined;
  let inactivite: Poignee | undefined;
  let demarrage: Poignee | undefined;

  const efface = (poignee: Poignee | undefined) => {
    if (poignee !== undefined) annule(poignee);
  };

  function relanceLInactivite(): void {
    efface(inactivite);
    inactivite = undefined;
    if (dependances.arretApresMs <= 0 || !dependances.veilleEnCours()) return;
    inactivite = programme(() => {
      inactivite = undefined;
      if (!dependances.veilleEnCours()) return;
      dependances.arreteLaVeille();
      dependances.onArretAutomatique();
    }, dependances.arretApresMs);
  }

  function programmeLeDemarrage(): void {
    const echeance = prochaineEcheance(dependances.heureDeDemarrage, horloge());
    if (echeance === undefined) return;
    demarrage = programme(() => {
      demarrage = undefined;
      if (!dependances.veilleEnCours()) dependances.demarreLaVeille();
      programmeLeDemarrage();
    }, echeance - horloge());
  }
  programmeLeDemarrage();

  return {
    surPartie(statut) {
      if (statut === "envoi") return;
      efface(finDeSerie);
      finDeSerie = programme(() => {
        finDeSerie = undefined;
        dependances.onFinDeSerie();
      }, dependances.finDeSerieMs);
      relanceLInactivite();
    },
    surVeilleDemarree: relanceLInactivite,
    surVeilleArretee() {
      efface(inactivite);
      inactivite = undefined;
    },
    arrete() {
      for (const poignee of [finDeSerie, inactivite, demarrage]) efface(poignee);
      finDeSerie = inactivite = demarrage = undefined;
    },
  };
}
