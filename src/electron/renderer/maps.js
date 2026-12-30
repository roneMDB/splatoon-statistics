/**
 * Onglet « Maps » : les maps du jeu, nom francais et nom anglais. Un clic ouvre
 * la map : sa vue en grand et son plan dans chaque mode.
 */

import { api, elements, messageDe } from "./elements.js";
import { aLOuvertureDe } from "./onglets.js";

/** @typedef {import("../../maps.ts").MapDuJeu} MapDuJeu */

/** @type {MapDuJeu[] | undefined} */
let maps;

/** La map ouverte ; `undefined` quand la grille est montree. @type {string | undefined} */
let ouverte;

/** Apostrophes, espaces et accents ignores : « umami » trouve « Um'ami ». @param {string} texte */
const compact = (texte) => texte.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** @param {string} texte */
function dis(texte) {
  elements.mapsEtat.textContent = texte;
  elements.mapsEtat.hidden = texte === "";
}

/** @param {MapDuJeu} map */
function vignetteDe(map) {
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "maps__map";
  bouton.dataset["cle"] = map.cle;
  if (map.vignette !== undefined) {
    const image = document.createElement("img");
    image.src = map.vignette;
    image.alt = "";
    bouton.append(image);
  }
  const nom = document.createElement("span");
  nom.className = "maps__nom";
  nom.textContent = map.francais;
  const anglais = document.createElement("span");
  anglais.className = "maps__anglais";
  anglais.lang = "en";
  anglais.textContent = map.anglais;
  bouton.append(nom, anglais);
  bouton.addEventListener("click", () => void ouvre(map));
  return bouton;
}

function afficheLaGrille() {
  if (maps === undefined) return;
  const cherche = compact(elements.mapsRecherche.value);
  const trouvees = maps.filter(
    (map) => compact(map.francais).includes(cherche) || compact(map.anglais).includes(cherche),
  );
  elements.mapsGrille.replaceChildren(...trouvees.map(vignetteDe));
  elements.mapsCompte.textContent =
    trouvees.length === 0 ? "Aucune map ne correspond." : `${trouvees.length} map${trouvees.length > 1 ? "s" : ""}`;
}

/** @param {MapDuJeu} map */
async function ouvre(map) {
  ouverte = map.cle;
  dis("");
  elements.mapsNom.textContent = map.francais;
  elements.mapsAnglais.textContent = map.anglais;
  elements.mapsVues.replaceChildren();
  elements.mapsImage.hidden = true;
  elements.mapsListe.hidden = true;
  elements.mapsFiche.hidden = false;
  elements.boutonMapsRetour.focus();

  try {
    const images = await api.imagesDeLaMap(map.cle);
    // Une autre map a pu etre ouverte, ou celle-ci fermee, pendant la lecture.
    if (ouverte !== map.cle) return;
    const vues = [
      ...(images.paysage === undefined ? [] : [{ libelle: "Vue", image: images.paysage }]),
      ...images.plans,
    ];
    if (vues.length === 0) {
      dis("Aucune image : lancez « npm run pictos » pour les télécharger.");
      return;
    }
    const boutons = vues.map(({ libelle, image }) => {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "maps__vue";
      bouton.textContent = libelle;
      bouton.addEventListener("click", () => {
        for (const autre of boutons) autre.setAttribute("aria-pressed", String(autre === bouton));
        elements.mapsImage.src = image;
        elements.mapsImage.alt = `${map.francais} — ${libelle}`;
        elements.mapsImage.hidden = false;
      });
      return bouton;
    });
    elements.mapsVues.replaceChildren(...boutons);
    boutons[0]?.click();
  } catch (erreur) {
    if (ouverte === map.cle) dis(`Images illisibles : ${messageDe(erreur)}`);
  }
}

function ferme() {
  const cle = ouverte;
  ouverte = undefined;
  dis("");
  elements.mapsFiche.hidden = true;
  elements.mapsListe.hidden = false;
  // Le clavier, et le defilement, reviennent a la map qu'on quitte.
  /** @type {HTMLElement | null} */ (elements.mapsGrille.querySelector(`[data-cle="${cle}"]`))?.focus();
}

async function charge() {
  if (maps !== undefined) return;
  try {
    maps = await api.listeDesMaps();
    afficheLaGrille();
  } catch (erreur) {
    dis(`Maps illisibles : ${messageDe(erreur)}`);
  }
}

elements.mapsRecherche.addEventListener("input", afficheLaGrille);
elements.boutonMapsRetour.addEventListener("click", ferme);
aLOuvertureDe("maps", () => void charge());
