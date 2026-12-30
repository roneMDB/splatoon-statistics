/**
 * Onglet « Armes » : les criteres de la note de performance, arme par arme,
 * tels que Splatelo les publie. Lus a l'ouverture de l'onglet.
 */

import { api, elements, messageDe } from "./elements.js";
import { aLOuvertureDe } from "./onglets.js";

/** @typedef {import("../../notePerf.ts").CriteresDesArmes} CriteresDesArmes */
/** @typedef {import("../../notePerf.ts").CritereDArme} CritereDArme */
/** @typedef {import("../../notePerf.ts").Mesure} Mesure */
/** @typedef {"nom" | "jouees" | Mesure} Colonne */

/** @type {ReadonlyArray<readonly [Mesure, string, string]>} */
const MESURES = [
  ["kill", "Élim.", "Éliminations"],
  ["assist", "Assist.", "Assistances"],
  ["death", "Morts", "Morts : en faire moins que l'attendu monte la note"],
  ["special", "Spé", "Spéciaux"],
  ["inked", "Encre", "Points d'encrage"],
];

/** @type {ReadonlyArray<readonly [Colonne, string, string]>} */
const COLONNES = [
  ["nom", "Arme", "Nom de l'arme"],
  ["jouees", "Mes parties", "Nombre de mes parties avec cette arme"],
  ...MESURES,
];

/** Ecart a 1 a partir duquel une valeur est mise en evidence. */
const ECART_NOTABLE = 0.15;

/** @type {CriteresDesArmes | undefined} */
let criteres;

/** Image de chaque arme, par cle. Lues une fois, apres le premier affichage. @type {Record<string, string> | undefined} */
let images;

/** @type {{ colonne: Colonne; croissant: boolean }} */
let tri = { colonne: "jouees", croissant: false };

/** @param {string} texte */
const sansAccents = (texte) => texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * @param {CritereDArme} a
 * @param {CritereDArme} b
 */
function compare(a, b) {
  const { colonne, croissant } = tri;
  const parNom = a.nom.localeCompare(b.nom, "fr");
  if (colonne === "nom") return croissant ? parNom : -parNom;
  const ecart = colonne === "jouees" ? a.jouees - b.jouees : a.facteurs[colonne] - b.facteurs[colonne];
  return (croissant ? ecart : -ecart) || parNom;
}

/**
 * L'image de l'arme, son nom francais, et son nom anglais s'il differe.
 * @param {CritereDArme} arme
 */
function identiteDe(arme) {
  const boite = document.createElement("div");
  boite.className = "armes__identite";
  // La place de l'image est gardee : les noms restent alignes sans elle.
  const cadre = document.createElement("span");
  cadre.className = "armes__image";
  const source = arme.cle === undefined ? undefined : images?.[arme.cle];
  if (source !== undefined) {
    const image = document.createElement("img");
    image.src = source;
    image.alt = "";
    cadre.append(image);
  }
  const noms = document.createElement("span");
  noms.textContent = arme.nom;
  if (arme.anglais !== undefined && arme.anglais !== arme.nom) {
    const anglais = document.createElement("span");
    anglais.className = "armes__anglais";
    anglais.lang = "en";
    anglais.textContent = arme.anglais;
    noms.append(anglais);
  }
  boite.append(cadre, noms);
  return boite;
}

/** Les images sont un plus : si elles manquent, le tableau garde ses noms. */
async function chargeLesImages() {
  if (images !== undefined) return;
  images = {};
  try {
    images = await api.imagesDesArmes();
    afficheLeTableau();
  } catch {
    images = undefined;
  }
}

function afficheLeTableau() {
  if (criteres === undefined) return;
  const cherche = sansAccents(elements.armesRecherche.value.trim());
  const lignes = criteres.armes
    .filter((arme) => !elements.armesMiennes.checked || arme.jouees > 0)
    .filter((arme) => [arme.nom, arme.anglais ?? ""].some((nom) => sansAccents(nom).includes(cherche)))
    .sort(compare);

  const entetes = document.createElement("tr");
  for (const [colonne, texte, titre] of COLONNES) {
    const cellule = document.createElement("th");
    cellule.scope = "col";
    const actif = tri.colonne === colonne;
    if (actif) cellule.setAttribute("aria-sort", tri.croissant ? "ascending" : "descending");
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "armes__tri";
    bouton.title = titre;
    bouton.dataset["colonne"] = colonne;
    bouton.textContent = `${texte}${actif ? (tri.croissant ? " ▲" : " ▼") : ""}`;
    bouton.addEventListener("click", () => {
      tri = { colonne, croissant: actif ? !tri.croissant : colonne === "nom" };
      afficheLeTableau();
      // L'en-tete vient d'etre refait : le clavier garde sa place.
      /** @type {HTMLElement | null} */ (
        elements.armesTableau.querySelector(`[data-colonne="${colonne}"]`)
      )?.focus();
    });
    cellule.append(bouton);
    entetes.append(cellule);
  }
  const tete = document.createElement("thead");
  tete.append(entetes);

  const corps = document.createElement("tbody");
  corps.append(
    ...lignes.map((arme) => {
      const ligne = document.createElement("tr");
      const nom = document.createElement("th");
      nom.scope = "row";
      nom.append(identiteDe(arme));
      const jouees = document.createElement("td");
      jouees.textContent = arme.jouees === 0 ? "—" : arme.jouees.toLocaleString("fr-FR");
      ligne.append(nom, jouees);
      for (const [mesure] of MESURES) {
        const cellule = document.createElement("td");
        const facteur = arme.facteurs[mesure];
        cellule.textContent = facteur.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        if (facteur >= 1 + ECART_NOTABLE) cellule.className = "armes__haut";
        if (facteur <= 1 - ECART_NOTABLE) cellule.className = "armes__bas";
        ligne.append(cellule);
      }
      return ligne;
    }),
  );
  elements.armesTableau.replaceChildren(tete, corps);
  elements.armesCompte.textContent =
    lignes.length === 0 ? "Aucune arme ne correspond." : `${lignes.length} arme${lignes.length > 1 ? "s" : ""}`;
}

/** @param {CriteresDesArmes} lus */
function affiche(lus) {
  criteres = lus;
  elements.armesPoids.replaceChildren(
    ...MESURES.map(([mesure, , titre]) => {
      const boite = document.createElement("div");
      const terme = document.createElement("dt");
      terme.textContent = titre.split(" :")[0] ?? titre;
      const donnee = document.createElement("dd");
      donnee.textContent = `${Math.round(lus.poids[mesure] * 100)} %`;
      boite.append(terme, donnee);
      return boite;
    }),
  );
  const morceaux = [
    lus.manches === undefined ? undefined : `calculés sur ${lus.manches.toLocaleString("fr-FR")} manches de compétition`,
    lus.calculeLe === undefined
      ? undefined
      : `mis à jour le ${new Date(lus.calculeLe).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`,
  ].filter((morceau) => morceau !== undefined);
  elements.armesSource.textContent =
    "Source : Splatelo (splatelo.esportbros.tv)" + (morceaux.length > 0 ? `, critères ${morceaux.join(", ")}.` : ".");
  elements.armesLecture.textContent =
    "Mise à jour automatique : une fois par jour, quand l'application est utilisée." +
    (lus.lusLe === undefined
      ? ""
      : ` Dernière lecture : ${new Date(lus.lusLe).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.`);
  afficheLeTableau();
}

/** @param {string} texte */
function dis(texte) {
  elements.armesEtat.textContent = texte;
  elements.armesEtat.hidden = texte === "";
}

/**
 * Lit les criteres et les affiche. Un echec laisse en place ceux deja montres.
 * @param {boolean} metsAJour Relire Splatelo tout de suite, sur demande.
 */
async function lis(metsAJour) {
  const avant = criteres;
  if (metsAJour || avant === undefined) dis("Lecture des critères sur Splatelo…");
  elements.boutonArmesRelire.disabled = true;
  try {
    const lus = await api.criteresDesArmes(metsAJour);
    if (lus !== undefined) affiche(lus);
    if (lus === undefined) dis("Critères indisponibles : Splatelo ne répond pas. Réessayez avec « Mettre à jour ».");
    else if (!metsAJour) dis("");
    else {
      const inchanges = avant !== undefined && JSON.stringify(avant.armes) === JSON.stringify(lus.armes);
      const heure = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
      dis(`Relu sur Splatelo à ${heure} : ${inchanges ? "aucun changement" : "critères mis à jour"}.`);
    }
  } catch (erreur) {
    // Le pont prefixe le message du processus principal : on ne garde que lui.
    const message = messageDe(erreur).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, "");
    dis(`Mise à jour impossible : ${message}.${avant === undefined ? "" : " Les critères affichés sont les derniers connus."}`);
  } finally {
    elements.boutonArmesRelire.disabled = false;
    elements.armesContenu.hidden = criteres === undefined;
  }
}

elements.armesRecherche.addEventListener("input", afficheLeTableau);
elements.armesMiennes.addEventListener("change", afficheLeTableau);
elements.boutonArmesRelire.addEventListener("click", () => void lis(true));
aLOuvertureDe("armes", () => {
  void lis(false);
  void chargeLesImages();
});
