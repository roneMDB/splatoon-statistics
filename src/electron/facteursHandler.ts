/**
 * Les facteurs d'arme de la note de performance (`src/notePerf.ts`), lus sur
 * Splatelo une fois par jour au plus et gardes dans un fichier local.
 *
 * `lis` ne rejette jamais : sans facteurs, les parties s'affichent sans note.
 * `metsAJour`, demande a la main, dit pourquoi la lecture a echoue.
 * N'importe pas `electron`, pour etre teste sans rien ouvrir.
 */

import { readFile, writeFile } from "node:fs/promises";
import { lisLesFacteurs, type FacteursDesArmes } from "../notePerf.ts";

export const ADRESSE_DES_FACTEURS = "https://splatelo.esportbros.tv/api/public/note-facteurs";

/** Le site recalcule ses facteurs chaque jour au plus. */
export const VALIDITE_DES_FACTEURS_MS = 24 * 60 * 60 * 1000;

/** Apres un echec, pas de nouvel essai avant ce delai. */
export const PAUSE_APRES_ECHEC_MS = 10 * 60 * 1000;

const DELAI_DE_LECTURE_MS = 4000;

/** Lit la reponse du site, en texte. */
export async function telechargeLesFacteurs(): Promise<string> {
  const reponse = await fetch(ADRESSE_DES_FACTEURS, { signal: AbortSignal.timeout(DELAI_DE_LECTURE_MS) });
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  return reponse.text();
}

export type Facteurs = {
  /** Les facteurs connus, relus s'ils ont plus d'un jour. */
  lis: () => Promise<FacteursDesArmes | undefined>;
  /** Relit le site tout de suite. Rejette si la lecture echoue ; les facteurs connus restent. */
  metsAJour: () => Promise<FacteursDesArmes>;
  /** Date de la derniere lecture reussie du site, en ISO. */
  derniereLecture: () => string | undefined;
};

export function creeLesFacteurs(dependances: {
  /** Fichier du cache. */
  chemin: string;
  telecharge?: () => Promise<string>;
  horloge?: () => number;
}): Facteurs {
  const telecharge = dependances.telecharge ?? telechargeLesFacteurs;
  const horloge = dependances.horloge ?? Date.now;

  let connus: FacteursDesArmes | undefined;
  let lusLe = -Infinity;
  let dernierEssai = -Infinity;
  let cache: Promise<void> | undefined;
  let lecture: Promise<FacteursDesArmes> | undefined;

  async function lisLeCache(): Promise<void> {
    try {
      const { le, reponse } = JSON.parse(await readFile(dependances.chemin, "utf8")) as { le: number; reponse: unknown };
      connus = lisLesFacteurs(reponse);
      if (connus !== undefined && typeof le === "number") lusLe = le;
    } catch {
      // Pas encore de cache, ou illisible : on lira le site.
    }
  }

  async function telechargeEtGarde(): Promise<FacteursDesArmes> {
    dernierEssai = horloge();
    const reponse: unknown = JSON.parse(await telecharge());
    const lus = lisLesFacteurs(reponse);
    if (lus === undefined) throw new Error("réponse inattendue");
    connus = lus;
    lusLe = horloge();
    try {
      await writeFile(dependances.chemin, JSON.stringify({ le: lusLe, reponse }));
    } catch (erreur) {
      console.error(`Facteurs d'arme non gardes : ${String(erreur)}`);
    }
    return lus;
  }

  /** Une lecture a la fois : deux demandes simultanees partagent la meme. */
  const rafraichis = () => (lecture ??= telechargeEtGarde().finally(() => (lecture = undefined)));

  async function lis(): Promise<FacteursDesArmes | undefined> {
    await (cache ??= lisLeCache());
    const maintenant = horloge();
    if (maintenant - lusLe >= VALIDITE_DES_FACTEURS_MS && maintenant - dernierEssai >= PAUSE_APRES_ECHEC_MS) {
      rafraichis().catch((erreur) => console.error(`Facteurs d'arme non rafraichis : ${String(erreur)}`));
    }
    // Des facteurs de la veille valent mieux qu'une attente.
    if (connus === undefined) await lecture?.catch(() => {});
    return connus;
  }

  async function metsAJour(): Promise<FacteursDesArmes> {
    await (cache ??= lisLeCache());
    return rafraichis();
  }

  const derniereLecture = () => (Number.isFinite(lusLe) ? new Date(lusLe).toISOString() : undefined);

  return { lis, metsAJour, derniereLecture };
}
