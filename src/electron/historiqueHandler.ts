/**
 * Fait vivre l'historique des parties (`src/historique.ts`) dans
 * l'application : ce que la veille envoie y entre au fil de l'eau, les derniers
 * matchs du compte y sont relus sur stat.ink, et le detail d'un match y est
 * pris avant d'aller le chercher.
 *
 * N'importe pas `electron` : la base, le reseau et l'horloge sont passes en
 * argument, ce qui permet de tester sans rien ouvrir.
 */

import type { FiltreDeLHistorique, Historique, PageDHistorique } from "../historique.ts";
import { idDuMatchStatink } from "../statink/client.ts";
import type { StatinkBattle, StatinkSalmon } from "../statink/types.ts";
import type { PartieDuPilote } from "../veille.ts";

/** Ecart minimal entre deux relectures de stat.ink qui ne sont pas forcees. */
export const INTERVALLE_DE_SYNCHRO_MS = 5 * 60 * 1000;

/** Plafond de la recuperation complete : 100 matchs par page. */
export const PAGES_MAX_DE_L_IMPORT = 300;

/** Pause entre deux pages de la recuperation complete, par egard pour stat.ink. */
export const PAUSE_ENTRE_PAGES_MS = 1000;

export type SynchroDeLHistorique = {
  enCours: boolean;
  /** Fin de la derniere relecture reussie, en ISO. */
  derniere?: string;
  /** Pourquoi la derniere relecture a echoue. */
  erreur?: string;
  /** Recuperation complete en cours : page lue, matchs lus jusque-la. */
  import?: { page: number; matchs: number };
  /** Fin de la derniere recuperation complete, et ce qu'elle a lu. */
  importFini?: { date: string; matchs: number; jobs: number };
};

export type EtatDeLHistorique = PageDHistorique & { synchro: SynchroDeLHistorique };

export type GestionnaireDHistorique = {
  /** Les `limite` parties les plus recentes, et ou en est la relecture de stat.ink. */
  liste: (limite: number, filtre?: FiltreDeLHistorique) => EtatDeLHistorique;
  /**
   * Relit les derniers matchs du compte sur stat.ink. Sans `force`, sans
   * effet si la derniere tentative a moins de `INTERVALLE_DE_SYNCHRO_MS`.
   */
  synchronise: (force?: boolean) => Promise<void>;
  /**
   * Lit tout le journal du compte, page apres page, et les Salmon Run. Sans
   * effet pendant une autre relecture.
   */
  importeTout: () => Promise<void>;
  /** Acces direct a la base, pour les statistiques et l'export. */
  base: () => Historique;
  /** Un evenement `partie` du pilote. Un envoi abouti fait lire son match. */
  surPartie: (partie: PartieDuPilote) => void;
  /** Le match d'une page stat.ink : celui de la base, sinon lu puis garde. */
  match: (url: string) => Promise<StatinkBattle>;
  /** Copie coherente de la base, pour la sauvegarde. */
  exporte: (chemin: string) => void;
};

export function creeLeGestionnaireDHistorique(dependances: {
  /** Ouvre la base, au premier besoin. */
  ouvre: () => Historique;
  /** Pseudo stat.ink ; vide, rien n'est relu. */
  utilisateur: () => string;
  /** Une page (100 matchs) du journal du compte ; la 1re rend les plus recents. */
  litUnePage: (utilisateur: string, page: number) => Promise<StatinkBattle[]>;
  /** Les Salmon Run du compte. Absent : ils ne sont pas relus. */
  litLesJobs?: (utilisateur: string) => Promise<StatinkSalmon[]>;
  /** Un match, par l'identifiant de sa page. */
  litLeMatch: (id: string) => Promise<StatinkBattle>;
  /** Le match d'une partie que la veille vient de signaler est dans la base. */
  onMatchRecu?: (match: StatinkBattle) => void;
  /** Appele a chaque changement de la liste ou de la relecture. */
  onChange: () => void;
  /** Ou dire qu'une ecriture a echoue : rien de ceci ne doit faire tomber l'application. */
  signale?: (message: string) => void;
  horloge?: () => number;
  pause?: (ms: number) => Promise<void>;
}): GestionnaireDHistorique {
  const { ouvre, utilisateur, litUnePage, litLesJobs, litLeMatch, onChange } = dependances;
  const pause = dependances.pause ?? ((ms: number) => new Promise<void>((fin) => setTimeout(fin, ms)));
  const signale = dependances.signale ?? ((message: string) => console.error(message));
  const horloge = dependances.horloge ?? Date.now;

  let historique: Historique | undefined;
  const base = () => (historique ??= ouvre());

  let synchro: SynchroDeLHistorique = { enCours: false };
  let derniereTentative = -Infinity;

  /** Lectures de match en cours, par adresse : deux depliages ne font qu'un appel. */
  const lectures = new Map<string, Promise<StatinkBattle>>();

  function liste(limite: number, filtre?: FiltreDeLHistorique): EtatDeLHistorique {
    return { ...base().liste(limite, filtre), synchro };
  }

  /** Lit les Salmon Run ; un echec n'empeche pas les matchs d'etre gardes. */
  async function relisLesJobs(compte: string): Promise<number> {
    if (litLesJobs === undefined) return 0;
    const jobs = await litLesJobs(compte);
    base().enregistreLesJobs(jobs);
    return jobs.length;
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
      base().enregistreDeStatink(await litUnePage(compte, 1));
      await relisLesJobs(compte);
      synchro = { ...reste, enCours: false, derniere: new Date(horloge()).toISOString() };
    } catch (erreur) {
      synchro = {
        ...reste,
        enCours: false,
        erreur: erreur instanceof Error ? erreur.message : String(erreur),
      };
    }
    onChange();
  }

  async function importeTout(): Promise<void> {
    const compte = utilisateur().trim();
    if (compte === "" || synchro.enCours) return;
    const { erreur: _erreur, import: _import, ...reste } = synchro;
    synchro = { ...reste, enCours: true, import: { page: 0, matchs: 0 } };
    onChange();
    const vus = new Set<string>();
    try {
      for (let page = 1; page <= PAGES_MAX_DE_L_IMPORT; page += 1) {
        if (page > 1) await pause(PAUSE_ENTRE_PAGES_MS);
        const matchs = await litUnePage(compte, page);
        // stat.ink rend la derniere page pour tout numero au-dela : une page
        // sans match nouveau est la fin du journal.
        const nouveaux = matchs.filter((match) => !vus.has(match.uuid));
        if (nouveaux.length === 0) break;
        for (const match of nouveaux) vus.add(match.uuid);
        base().enregistreDeStatink(nouveaux);
        synchro = { ...synchro, import: { page, matchs: vus.size } };
        onChange();
      }
      const jobs = await relisLesJobs(compte);
      const date = new Date(horloge()).toISOString();
      synchro = { ...reste, enCours: false, derniere: date, importFini: { date, matchs: vus.size, jobs } };
    } catch (erreur) {
      synchro = {
        ...reste,
        enCours: false,
        erreur: `Récupération complète interrompue après ${vus.size} matchs : ${erreur instanceof Error ? erreur.message : String(erreur)}`,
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
      match(partie.url)
        .then((lu) => dependances.onMatchRecu?.(lu))
        .catch(() => {});
    }
  }

  return { liste, synchronise, importeTout, base, surPartie, match, exporte: (chemin) => base().exporte(chemin) };
}
