/**
 * Ce que partagent les vues de l'onglet « Maps » (`maps.js`, `preparation.js`) :
 * les maps, mon bilan, mes notes et la rotation, lus une fois puis gardes.
 */

import { api } from "./elements.js";

/** @typedef {import("../../maps.ts").MapDuJeu} MapDuJeu */
/** @typedef {import("../../bilanDesMaps.ts").BilanDeMap} BilanDeMap */
/** @typedef {import("../../bilanDesMaps.ts").Lieu} Lieu */
/** @typedef {import("../../notesDesMaps.ts").Sujet} Sujet */

/** Les modes, classes d'abord. @type {ReadonlyArray<readonly [Exclude<Sujet, "general">, string]>} */
export const MODES = [
  ["area", "Défense de Zone"],
  ["yagura", "Expédition Risquée"],
  ["hoko", "Mission Bazookarpe"],
  ["asari", "Pluie de Palourdes"],
  ["nawabari", "Guerre de Territoire"],
];

/** @param {string} regle */
export const nomDuMode = (regle) => MODES.find(([cle]) => cle === regle)?.[1] ?? regle;

export const donnees = {
  /** @type {MapDuJeu[]} */
  maps: [],
  /** Une map jamais jouee est absente ; `undefined` tant que rien n'est lu. @type {Record<string, BilanDeMap> | undefined} */
  bilans: undefined,
  /** @type {import("../../notesDesMaps.ts").NotesDesMaps} */
  notes: {},
  /** Faux si le fichier de notes n'a pas pu etre lu : on n'ecrit alors rien. */
  notesLues: false,
  /** @type {import("../../rotation.ts").CreneauDeRotation[]} */
  creneaux: [],
};

/** @param {string} cle */
export const mapDe = (cle) => donnees.maps.find((map) => map.cle === cle);

/** Les creneaux en cours ou a venir ou la map est en jeu. @param {string} cle */
export const creneauxDe = (cle) =>
  donnees.creneaux.filter((c) => Date.parse(c.fin) > Date.now() && c.stages.some((stage) => stage.cle === cle));

/** Les creneaux ou la map est en jeu maintenant. @param {string} cle */
export const enJeu = (cle) => creneauxDe(cle).filter((c) => Date.parse(c.debut) <= Date.now());

/** @param {string} cle @param {Sujet} sujet */
export const noteDe = (cle, sujet) => donnees.notes[cle]?.[sujet] ?? "";

/** Numero de la derniere demande : la reponse d'une demande depassee est ignoree. */
let demande = 0;

/** @param {Lieu} lieu */
export async function lisLesBilans(lieu) {
  const mienne = ++demande;
  const lus = await api.bilanDesMaps(lieu);
  if (mienne === demande) donnees.bilans = lus;
}

export async function lisLesNotes() {
  donnees.notes = await api.notesDesMaps();
  donnees.notesLues = true;
}

/** @param {string} cle @param {Sujet} sujet @param {string} texte */
export async function enregistreLaNote(cle, sujet, texte) {
  const avant = noteDe(cle, sujet);
  const siennes = (donnees.notes[cle] ??= {});
  siennes[sujet] = texte;
  try {
    await api.enregistreNoteDeMap({ cle, sujet, texte });
  } catch (erreur) {
    // Pas sur disque : la prochaine frappe doit pouvoir retenter le meme texte.
    if (siennes[sujet] === texte) siennes[sujet] = avant;
    throw erreur;
  }
}
