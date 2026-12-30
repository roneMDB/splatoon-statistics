/**
 * Onglet « Maps », les deux vues de serie : « Préparer une compétition » (les
 * manches annoncees, avec plan, bilan, notes et points a travailler) et
 * « Tirage au sort » (une serie de maps et de modes pour une intra).
 */

import { api, elements, messageDe } from "./elements.js";
import { donnees, mapDe, MODES, nomDuMode, noteDe } from "./mapsDonnees.js";
import { dis, listeDesPoints, montreLaVueDesMaps, ouvreLaMap, quandLaVueSOuvre, tuilesDuBilan } from "./maps.js";
import { el } from "./statistiques.js";
import { enTexte, tireAuSort } from "./tirage.js";

/** @typedef {import("./tirage.js").Manche} Manche */

/** Ou la preparation est gardee d'un lancement a l'autre. */
const RANGEMENT = "preparation-maps";

/** Stage de festival : hors des matchs classes et prives, il ne se tire pas. */
const HORS_TIRAGE = "grand_arena";

/** @returns {Manche[]} */
function lisLaPreparation() {
  try {
    const lue = JSON.parse(localStorage.getItem(RANGEMENT) ?? "[]");
    return Array.isArray(lue)
      ? lue.filter((m) => typeof m?.cle === "string" && MODES.some(([regle]) => regle === m.regle))
      : [];
  } catch {
    return [];
  }
}

let manches = lisLaPreparation();

/** @type {Manche[]} */
let tirage = [];

/** @param {Manche[]} nouvelles */
function change(nouvelles) {
  manches = nouvelles;
  localStorage.setItem(RANGEMENT, JSON.stringify(manches));
  afficheLaPreparation();
}

/** Le plan du mode, ou a defaut la vue de la map. @param {Manche} manche @param {HTMLImageElement} image */
async function chargeLePlan(manche, image) {
  try {
    const images = await api.imagesDeLaMap(manche.cle);
    const source = images.plans.find((plan) => plan.regle === manche.regle)?.image ?? images.paysage;
    if (source === undefined) return;
    image.src = source;
    image.hidden = false;
  } catch {
    // La manche se lit sans son plan.
  }
}

/** @param {string} texte @param {() => void} action @param {string} [titre] */
function petitBouton(texte, action, titre) {
  const bouton = el("button", "bouton--discret maps__petit", texte);
  bouton.type = "button";
  if (titre !== undefined) {
    bouton.title = titre;
    bouton.setAttribute("aria-label", titre);
  }
  bouton.addEventListener("click", action);
  return bouton;
}

/** @param {Manche} manche @param {number} rang */
function carteDeLaManche(manche, rang) {
  const map = mapDe(manche.cle);
  const nom = map?.francais ?? manche.cle;
  const carte = el("article", "maps__manche");
  const entete = el("div", "maps__manche-entete");
  const titre = el("h4", "", `${rang + 1}. ${nomDuMode(manche.regle)} — ${nom}`);
  const actions = el("div", "maps__actions");
  if (rang > 0) {
    actions.append(
      petitBouton("↑", () => {
        const copie = [...manches];
        copie.splice(rang - 1, 0, ...copie.splice(rang, 1));
        change(copie);
      }, `Monter ${nom}`),
    );
  }
  const sujet = MODES.find(([regle]) => regle === manche.regle)?.[0] ?? "general";
  actions.append(
    petitBouton("Ouvrir", () => ouvreLaMap(manche.cle, sujet), `Ouvrir la fiche de ${nom}`),
    petitBouton("Retirer", () => change(manches.filter((_, autre) => autre !== rang)), `Retirer ${nom}`),
  );
  entete.append(titre, actions);

  const image = el("img", "maps__image");
  image.alt = `Plan de ${nom} en ${nomDuMode(manche.regle)}`;
  image.hidden = true;
  void chargeLePlan(manche, image);

  const texte = el("div", "maps__manche-texte");
  if (map !== undefined && map.anglais !== map.francais) texte.append(el("p", "maps__anglais", map.anglais));
  const bilan = donnees.bilans?.[manche.cle]?.parMode.find((mode) => mode.cle === manche.regle);
  if (bilan !== undefined) texte.append(tuilesDuBilan(bilan));
  const points = bilan?.aTravailler ?? (donnees.bilans === undefined ? [] : ["Jamais jouée dans ce mode : à découvrir avant le jour J."]);
  if (points.length > 0) texte.append(el("h5", "maps__titre", "À travailler"), listeDesPoints(points));
  const notes = [noteDe(manche.cle, sujet), noteDe(manche.cle, "general")].filter((note) => note.trim() !== "");
  texte.append(
    el("h5", "maps__titre", "Mes notes"),
    ...(notes.length > 0
      ? notes.map((note) => el("p", "maps__note-lue", note))
      : [el("p", "maps__anglais", "Aucune note. « Ouvrir » pour en écrire une.")]),
  );
  carte.append(entete, image, texte);
  return carte;
}

function afficheLaPreparation() {
  if (elements.prepaMap.options.length === 0) {
    elements.prepaMap.append(...donnees.maps.map((map) => new Option(`${map.francais} (${map.anglais})`, map.cle)));
  }
  elements.prepaManches.replaceChildren(
    ...(manches.length === 0
      ? [el("p", "maps__anglais", "Ajoutez les maps et modes annoncés : la fiche de préparation se construit ici.")]
      : manches.map(carteDeLaManche)),
  );
  elements.boutonPrepaCopier.disabled = manches.length === 0;
  elements.boutonPrepaVider.disabled = manches.length === 0;
}

/** @param {readonly Manche[]} liste */
async function copie(liste) {
  try {
    await api.copyToClipboard(enTexte(liste, mapDe, nomDuMode));
    dis("Liste copiée : collez-la dans Discord.");
  } catch (erreur) {
    dis(`Copie impossible : ${messageDe(erreur)}`);
  }
}

elements.prepaMode.append(...MODES.map(([regle, nom]) => new Option(nom, regle)));
elements.boutonPrepaAjouter.addEventListener("click", () => {
  if (elements.prepaMap.value === "") return;
  change([...manches, { cle: elements.prepaMap.value, regle: elements.prepaMode.value }]);
});
elements.boutonPrepaCopier.addEventListener("click", () => void copie(manches));
elements.boutonPrepaVider.addEventListener("click", () => change([]));
quandLaVueSOuvre("preparation", afficheLaPreparation);

/* --- Tirage au sort --- */

/** La Guerre de Territoire n'est pas cochee d'office : une intra se joue sur les modes classes. */
elements.tirageModes.append(
  ...MODES.map(([regle, nom]) => {
    const etiquette = el("label");
    const coche = el("input");
    coche.type = "checkbox";
    coche.value = regle;
    coche.checked = regle !== "nawabari";
    etiquette.append(coche, ` ${nom}`);
    return etiquette;
  }),
);

function afficheLeTirage() {
  elements.tirageListe.replaceChildren(
    ...tirage.map(({ cle, regle }) => {
      const map = mapDe(cle);
      const ligne = el("li");
      if (map?.vignette !== undefined) {
        const image = el("img");
        image.src = map.vignette;
        image.alt = "";
        ligne.append(image);
      }
      const noms = el("span", "", `${nomDuMode(regle)} — ${map?.francais ?? cle}`);
      noms.append(el("span", "maps__anglais", map?.anglais));
      ligne.append(noms);
      return ligne;
    }),
  );
  elements.boutonTirageCopier.disabled = tirage.length === 0;
  elements.boutonTiragePreparer.disabled = tirage.length === 0;
}

elements.boutonTirage.addEventListener("click", () => {
  const modes = [...elements.tirageModes.querySelectorAll("input")].filter((c) => c.checked).map((c) => c.value);
  const maps = donnees.maps.map((map) => map.cle).filter((cle) => cle !== HORS_TIRAGE);
  const demandees = Math.trunc(elements.tirageNombre.valueAsNumber);
  const nombre = Math.min(maps.length, Math.max(1, Number.isFinite(demandees) ? demandees : 7));
  elements.tirageNombre.value = String(nombre);
  dis(modes.length === 0 ? "Cochez au moins un mode." : "");
  tirage = tireAuSort({ maps, modes, nombre });
  afficheLeTirage();
});
elements.boutonTirageCopier.addEventListener("click", () => void copie(tirage));
elements.boutonTiragePreparer.addEventListener("click", () => {
  // Ajoute a la suite : une competition deja preparee n'est pas effacee.
  const nouvelles = tirage.filter((t) => !manches.some((m) => m.cle === t.cle && m.regle === t.regle));
  change([...manches, ...nouvelles]);
  montreLaVueDesMaps("preparation");
});
quandLaVueSOuvre("tirage", afficheLeTirage);
