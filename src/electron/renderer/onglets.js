/**
 * Les deux onglets de la vue principale : « Nouvelle session » (le formulaire
 * de recuperation) et « Parties envoyées » (l'historique, voir `envois.js`).
 *
 * L'onglet choisi est retenu d'une ouverture a l'autre, dans le stockage du
 * navigateur : une simple commodite, sans consequence s'il est perdu.
 */

import { elements } from "./elements.js";

/** @typedef {"session" | "envois"} Onglet */

const CLE_DE_STOCKAGE = "onglet-courant";

/** @type {Onglet} */
let courant = "session";

/** L'onglet montre. */
export function ongletCourant() {
  return courant;
}

/**
 * Montre un onglet et son panneau. Ouvrir « Parties envoyées » eteint sa
 * pastille de nouveaute.
 * @param {Onglet} nom
 */
export function montreLOnglet(nom) {
  courant = nom;
  for (const [onglet, panneau, cle] of /** @type {const} */ ([
    [elements.ongletSession, elements.panneauSession, "session"],
    [elements.ongletEnvois, elements.envois, "envois"],
  ])) {
    const actif = cle === nom;
    onglet.setAttribute("aria-selected", String(actif));
    onglet.tabIndex = actif ? 0 : -1;
    panneau.hidden = !actif;
  }
  if (nom === "envois") elements.ongletEnvoisPastille.hidden = true;
  try {
    localStorage.setItem(CLE_DE_STOCKAGE, nom);
  } catch {
    // Stockage indisponible : l'onglet ne sera simplement pas retenu.
  }
}

/** Signale une partie arrivee pendant qu'on regarde l'autre onglet. */
export function signaleUneNouvellePartie() {
  if (courant !== "envois") elements.ongletEnvoisPastille.hidden = false;
}

elements.ongletSession.addEventListener("click", () => montreLOnglet("session"));
elements.ongletEnvois.addEventListener("click", () => montreLOnglet("envois"));

// Fleches gauche et droite, comme dans toute liste d'onglets.
elements.onglets.addEventListener("keydown", (evenement) => {
  if (evenement.key !== "ArrowLeft" && evenement.key !== "ArrowRight") return;
  evenement.preventDefault();
  const suivant = courant === "session" ? "envois" : "session";
  montreLOnglet(suivant);
  (suivant === "session" ? elements.ongletSession : elements.ongletEnvois).focus();
});

/** @type {string | null} */
let retenu = null;
try {
  retenu = localStorage.getItem(CLE_DE_STOCKAGE);
} catch {
  retenu = null;
}
montreLOnglet(retenu === "envois" ? "envois" : "session");
