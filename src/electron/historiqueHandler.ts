/**
 * Fait vivre l'historique des parties (`src/historique.ts`) dans
 * l'application : ce que la veille envoie y entre au fil de l'eau, les derniers
 * matchs du compte y sont relus sur stat.ink, et le detail d'un match y est
 * pris avant d'aller le chercher.
 *
 * N'importe pas `electron` : la base, le reseau et l'horloge sont passes en
 * argument, ce qui permet de tester sans rien ouvrir.
 */

import type { Historique, PageDHistorique } from "../historique.ts";
import { idDuMatchStatink } from "../statink/client.ts";
import type { StatinkBattle } from "../statink/types.ts";
import type { PartieDuPilote } from "../veille.ts";

/** Ecart minimal entre deux relectures de stat.ink qui ne sont pas forcees. */
export const INTERVALLE_DE_SYNCHRO_MS = 5 * 60 * 1000;

export type SynchroDeLHistorique = {
  enCours: boolean;
  /** Fin de la derniere relecture reussie, en ISO. */
  derniere?: string;
  /** Pourquoi la derniere relecture a echoue. */
  erreur?: string;
};

export type EtatDeLHistorique = PageDHistorique & { synchro: SynchroDeLHistorique };

export type GestionnaireDHistorique = {
  /** Les `limite` parties les plus recentes, et ou en est la relecture de stat.ink. */
  liste: (limite: number) => EtatDeLHistorique;
  /**
   * Relit les derniers matchs du compte sur stat.ink. Sans `force`, sans
   * effet si la derniere tentative a moins de `INTERVALLE_DE_SYNCHRO_MS`.
   */
  synchronise: (force?: boolean) => Promise<void>;
  /** Un evenement `partie` du pilote. Un envoi abouti fait lire son match. */
  surPartie: (partie: PartieDuPilote) => void;
  /** Le match d'une page stat.ink : celui de la base, sinon lu puis garde. */
  match: (url: string) => Promise<StatinkBattle>;
};

export function creeLeGestionnaireDHistorique(dependances: {
  /** Ouvre la base, au premier besoin. */
  ouvre: () => Historique;
  /** Pseudo stat.ink ; vide, rien n'est relu. */
  utilisateur: () => string;
  /** La premiere page (les 100 derniers matchs) du journal du compte. */
  litLesDerniers: (utilisateur: string) => Promise<StatinkBattle[]>;
  /** Un match, par l'identifiant de sa page. */
  litLeMatch: (id: string) => Promise<StatinkBattle>;
  /** Appele a chaque changement de la liste ou de la relecture. */
  onChange: () => void;
  /** Ou dire qu'une ecriture a echoue : rien de ceci ne doit faire tomber l'application. */
  signale?: (message: string) => void;
  horloge?: () => number;
}): GestionnaireDHistorique {
  const { ouvre, utilisateur, litLesDerniers, litLeMatch, onChange } = dependances;
  const signale = dependances.signale ?? ((message: string) => console.error(message));
  const horloge = dependances.horloge ?? Date.now;

  let historique: Historique | undefined;
  const base = () => (historique ??= ouvre());

  let synchro: SynchroDeLHistorique = { enCours: false };
  let derniereTentative = -Infinity;

  /** Lectures de match en cours, par adresse : deux depliages ne font qu'un appel. */
  const lectures = new Map<string, Promise<StatinkBattle>>();

  function liste(limite: number): EtatDeLHistorique {
    return { ...base().liste(limite), synchro };
  }

  async function synchronise(force = false): Promise<void> {
    const compte = utilisateur().trim();
    if (compte === "" || synchro.enCours) return;
    const maintenant = horloge();
    if (!force && maintenant - derniereTentative < INTERVALLE_DE_SYNCHRO_MS) return;
    derniereTentative = maintenant;

    const { erreur: _erreur, ...reste } = synchro;
    synchro = { ...reste, enCours: true };
    onChange();
    try {
      base().enregistreDeStatink(await litLesDerniers(compte));
      synchro = { enCours: false, derniere: new Date(horloge()).toISOString() };
    } catch (erreur) {
      synchro = {
        ...reste,
        enCours: false,
        erreur: erreur instanceof Error ? erreur.message : String(erreur),
      };
    }
    onChange();
  }

  function match(url: string): Promise<StatinkBattle> {
    const id = idDuMatchStatink(url);
    if (id === undefined) return Promise.reject(new Error("Cette adresse n'est pas celle d'un match stat.ink."));
    const garde = base().match(url);
    if (garde !== undefined) return Promise.resolve(garde);

    let lecture = lectures.get(url);
    if (lecture === undefined) {
      lecture = litLeMatch(id)
        .then((lu) => {
          try {
            base().enregistreDeStatink([lu]);
            onChange();
          } catch (erreur) {
            signale(`Historique : match non garde (${String(erreur)})`);
          }
          return lu;
        })
        .finally(() => lectures.delete(url));
      lectures.set(url, lecture);
    }
    return lecture;
  }

  function surPartie(partie: PartieDuPilote): void {
    try {
      if (!base().enregistreDeLaVeille(partie)) return;
    } catch (erreur) {
      signale(`Historique : partie non enregistree (${String(erreur)})`);
      return;
    }
    onChange();
    // Le match vient d'arriver sur stat.ink : on le lit tout de suite, pour
    // que son depliage n'attende pas le reseau. Un echec n'est pas grave, la
    // prochaine relecture le rattrapera.
    if ((partie.statut === "envoyee" || partie.statut === "deja") && partie.url !== undefined) {
      match(partie.url).catch(() => {});
    }
  }

  return { liste, synchronise, surPartie, match };
}
