/**
 * Les onglets de la vue principale : « Nouvelle session » (le formulaire de
 * recuperation), « Parties envoyées » (l'historique, voir `envois.js`),
 * « Statistiques » (voir `statistiques.js`), « Armes » (voir `armes.js`) et
 * « Maps » (voir `maps.js`).
 *
 * L'application s'ouvre toujours sur « Parties envoyées » : c'est ce qu'on
 * vient regarder pendant une session.
 */

import { elements } from "./elements.js";

/** @typedef {"session" | "envois" | "statistiques" | "armes" | "maps"} Onglet */

/** @type {Onglet} */
let courant = "envois";

/** Ce qu'on appelle a l'ouverture d'un onglet. */
/** @type {Map<Onglet, () => void>} */
const aLOuverture = new Map();

/** Onglet, bouton, panneau, dans l'ordre d'affichage. */
const ONGLETS = /** @type {const} */ ([
  ["session", elements.ongletSession, elements.panneauSession],
  ["envois", elements.ongletEnvois, elements.envois],
  ["statistiques", elements.ongletStatistiques, elements.statistiques],
  ["armes", elements.ongletArmes, elements.armes],
  ["maps", elements.ongletMaps, elements.maps],
]);

/** L'onglet montre. */
export function ongletCourant() {
  return courant;
}

/**
 * Appelle `action` chaque fois que l'onglet `nom` s'ouvre.
 * @param {Onglet} nom
 * @param {() => void} action
 */
export function aLOuvertureDe(nom, action) {
  aLOuverture.set(nom, action);
}

/**
 * Montre un onglet et son panneau. Ouvrir « Parties envoyées » eteint sa
 * pastille de nouveaute.
 * @param {Onglet} nom
 */
export function montreLOnglet(nom) {
  courant = nom;
  for (const [cle, onglet, panneau] of ONGLETS) {
    const actif = cle === nom;
    onglet.setAttribute("aria-selected", String(actif));
    onglet.tabIndex = actif ? 0 : -1;
    panneau.hidden = !actif;
  }
  if (nom === "envois") elements.ongletEnvoisPastille.hidden = true;
  aLOuverture.get(nom)?.();
}

/** Signale une partie arrivee pendant qu'on regarde un autre onglet. */
export function signaleUneNouvellePartie() {
  if (courant !== "envois") elements.ongletEnvoisPastille.hidden = false;
}

for (const [cle, onglet] of ONGLETS) onglet.addEventListener("click", () => montreLOnglet(cle));

// Fleches gauche et droite, comme dans toute liste d'onglets.
elements.onglets.addEventListener("keydown", (evenement) => {
  if (evenement.key !== "ArrowLeft" && evenement.key !== "ArrowRight") return;
  evenement.preventDefault();
  const rang = ONGLETS.findIndex(([cle]) => cle === courant);
  const pas = evenement.key === "ArrowRight" ? 1 : ONGLETS.length - 1;
  const [suivant, bouton] = ONGLETS[(rang + pas) % ONGLETS.length] ?? ONGLETS[0];
  montreLOnglet(suivant);
  bouton.focus();
});

montreLOnglet("envois");
