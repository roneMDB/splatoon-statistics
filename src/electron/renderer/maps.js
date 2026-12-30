/**
 * Onglet « Maps » : la grille des maps avec mon bilan et la rotation, et la
 * fiche d'une map (plans, bilan par mode, notes de strategie). La preparation
 * et le tirage au sort vivent dans `preparation.js`.
 */

import { api, elements, messageDe } from "./elements.js";
import {
  creneauxDe,
  donnees,
  enJeu,
  enregistreLaNote,
  lisLesBilans,
  lisLesNotes,
  mapDe,
  MODES,
  noteDe,
  nomDuMode,
} from "./mapsDonnees.js";
import { formateLaDate, formateLHeure } from "./matchs.js";
import { aLOuvertureDe, ongletCourant } from "./onglets.js";
import { couleurDuTaux, el, enNote, fr, heureCourte, kam, lienStatink, pct, tableDeGroupes, taux, tuiles } from "./statistiques.js";

/** @typedef {import("./mapsDonnees.js").MapDuJeu} MapDuJeu */
/** @typedef {import("./mapsDonnees.js").Sujet} Sujet */
/** @typedef {"liste" | "preparation" | "tirage"} Vue */

/** Parties decidees au-dessous desquelles une map n'est classee ni forte ni faible. */
const ECHANTILLON_MIN = 5;

/** La vue montree quand aucune fiche n'est ouverte. @type {Vue} */
let vue = "liste";

/** La fiche ouverte. @type {{ cle: string; sujet: Sujet; images?: import("../../maps.ts").ImagesDeLaMap } | undefined} */
let fiche;

/** L'historique a change depuis le dernier calcul des bilans. */
let perime = true;

/** Ce que chaque vue fait quand elle se montre. @type {Map<Vue, () => void>} */
const aLaVue = new Map();

/** @param {Vue} nom @param {() => void} action */
export function quandLaVueSOuvre(nom, action) {
  aLaVue.set(nom, action);
}

/** Apostrophes, espaces et accents ignores : « umami » trouve « Um'ami ». @param {string} texte */
const compact = (texte) => texte.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** @param {string} texte */
export function dis(texte) {
  elements.mapsEtat.textContent = texte;
  elements.mapsEtat.hidden = texte === "";
}

const VUES = /** @type {const} */ ([
  ["liste", elements.boutonMapsVueListe, elements.mapsListe],
  ["preparation", elements.boutonMapsVuePreparation, elements.mapsPreparation],
  ["tirage", elements.boutonMapsVueTirage, elements.mapsTirage],
]);

function montreLaBonneVue() {
  elements.mapsFiche.hidden = fiche === undefined;
  elements.mapsSousOnglets.hidden = fiche !== undefined;
  for (const [nom, bouton, panneau] of VUES) {
    bouton.setAttribute("aria-pressed", String(nom === vue));
    panneau.hidden = fiche !== undefined || nom !== vue;
  }
  if (fiche === undefined) aLaVue.get(vue)?.();
}

/** @param {Vue} nom */
export function montreLaVueDesMaps(nom) {
  vue = nom;
  dis("");
  montreLaBonneVue();
}

/* --- La grille --- */

/** Le taux de victoire sert a classer s'il repose sur assez de parties. @param {string} cle */
function tauxFiable(cle) {
  const bilan = donnees.bilans?.[cle];
  return bilan === undefined || bilan.victoires + bilan.defaites < ECHANTILLON_MIN ? undefined : taux(bilan);
}

/**
 * Couleur d'une map. Mes taux par map tiennent entre 30 et 70 % : l'echelle est
 * resserree sur cette plage, sinon tout parait gris.
 * @param {number | undefined} valeur
 */
const couleurDeLaMap = (valeur) =>
  couleurDuTaux(valeur === undefined ? undefined : Math.min(1, Math.max(0, 0.5 + (valeur - 0.5) * 3)));

/** @param {MapDuJeu} map */
function vignetteDe(map) {
  const bouton = el("button", "maps__map");
  bouton.type = "button";
  bouton.dataset["cle"] = map.cle;
  if (map.vignette !== undefined) {
    const image = el("img");
    image.src = map.vignette;
    image.alt = "";
    bouton.append(image);
  }
  const anglais = el("span", "maps__anglais", map.anglais);
  anglais.lang = "en";
  bouton.append(el("span", "maps__nom", map.francais), anglais);

  if (donnees.bilans !== undefined) {
    const bilan = donnees.bilans[map.cle];
    const ligne = el("span", "maps__bilan");
    const pastille = el("span", "maps__pastille");
    pastille.style.background = couleurDeLaMap(tauxFiable(map.cle));
    ligne.append(
      pastille,
      bilan === undefined
        ? "jamais jouée"
        : `${pct(bilan.victoires, bilan.victoires + bilan.defaites)} · ${fr(bilan.parties)} partie${bilan.parties > 1 ? "s" : ""}`,
    );
    bouton.append(ligne);
  }
  const modes = [...new Set(enJeu(map.cle).map((c) => c.regleNom))];
  if (modes.length > 0) bouton.append(el("span", "maps__en-jeu", `En jeu : ${modes.join(", ")}`));
  bouton.addEventListener("click", () => ouvreLaMap(map.cle));
  return bouton;
}

function afficheLaGrille() {
  const cherche = compact(elements.mapsRecherche.value);
  const tri = elements.mapsTri.value;
  const trouvees = donnees.maps
    .filter((map) => compact(map.francais).includes(cherche) || compact(map.anglais).includes(cherche))
    .filter((map) => !elements.mapsEnJeu.checked || enJeu(map.cle).length > 0);
  if (tri !== "nom") {
    // Les maps trop peu jouees finissent la liste, dans les deux sens.
    const sens = tri === "faibles" ? 1 : -1;
    trouvees.sort((a, b) => {
      const [deA, deB] = [tauxFiable(a.cle), tauxFiable(b.cle)];
      if (deA === undefined || deB === undefined) return Number(deA === undefined) - Number(deB === undefined);
      return sens * (deA - deB);
    });
  }
  elements.mapsGrille.replaceChildren(...trouvees.map(vignetteDe));
  elements.mapsCompte.textContent =
    trouvees.length === 0 ? "Aucune map ne correspond." : `${trouvees.length} map${trouvees.length > 1 ? "s" : ""}`;
}

/* --- La fiche --- */

/** Ouvre la fiche d'une map, sur un mode ou sur la map entiere. @param {string} cle @param {Sujet} [sujet] */
export function ouvreLaMap(cle, sujet = "general") {
  const map = mapDe(cle);
  if (map === undefined) return;
  const mienne = { cle, sujet };
  fiche = mienne;
  dis("");
  elements.mapsNom.textContent = map.francais;
  elements.mapsAnglais.textContent = map.anglais;
  montreLaBonneVue();
  afficheLaFiche();
  elements.maps.scrollIntoView();
  elements.boutonMapsRetour.focus({ preventScroll: true });

  api
    .imagesDeLaMap(cle)
    .then((images) => {
      // Une autre fiche a pu s'ouvrir, ou celle-ci se fermer, pendant la lecture.
      if (fiche !== mienne) return;
      fiche.images = images;
      afficheLImage();
    })
    .catch((erreur) => {
      if (fiche === mienne) dis(`Images illisibles : ${messageDe(erreur)}`);
    });
}

function fermeLaFiche() {
  gardeLaNote();
  const cle = fiche?.cle;
  fiche = undefined;
  dis("");
  montreLaBonneVue();
  // Le clavier, et le defilement, reviennent a la map qu'on quitte.
  if (vue === "liste") {
    /** @type {HTMLElement | null} */ (elements.mapsGrille.querySelector(`[data-cle="${cle}"]`))?.focus();
  }
}

function afficheLaFiche() {
  if (fiche === undefined) return;
  const { sujet } = fiche;
  /** @type {ReadonlyArray<readonly [Sujet, string]>} */
  const choix = [["general", "Toute la map"], ...MODES];
  elements.mapsVues.replaceChildren(
    ...choix.map(([cle, nom]) => {
      const bouton = el("button", "maps__vue", nom);
      bouton.type = "button";
      bouton.setAttribute("aria-pressed", String(cle === sujet));
      bouton.addEventListener("click", () => {
        if (fiche === undefined) return;
        gardeLaNote();
        fiche.sujet = cle;
        afficheLaFiche();
        // Les boutons viennent d'etre refaits : le clavier garde sa place.
        /** @type {HTMLElement | null} */ (elements.mapsVues.querySelector('[aria-pressed="true"]'))?.focus();
      });
      return bouton;
    }),
  );
  afficheLImage();
  afficheLaRotation();
  afficheLeBilan();
  elements.mapsNoteTitre.textContent = sujet === "general" ? "Mes notes sur cette map" : `Mes notes en ${nomDuMode(sujet)}`;
  elements.mapsNote.value = noteDe(fiche.cle, sujet);
  elements.mapsNote.disabled = !donnees.notesLues;
  elements.mapsNoteEtat.textContent = donnees.notesLues ? "" : "Notes indisponibles.";
}

function afficheLImage() {
  if (fiche === undefined) return;
  const { cle, sujet, images } = fiche;
  const image = sujet === "general" ? images?.paysage : images?.plans.find((plan) => plan.regle === sujet)?.image;
  elements.mapsImage.hidden = image === undefined;
  if (image !== undefined) {
    elements.mapsImage.src = image;
    elements.mapsImage.alt = `${mapDe(cle)?.francais ?? cle} — ${sujet === "general" ? "vue" : `plan en ${nomDuMode(sujet)}`}`;
  }
  const aucune = images !== undefined && images.paysage === undefined && images.plans.length === 0;
  elements.mapsSansImage.hidden = images === undefined || image !== undefined;
  elements.mapsSansImage.textContent = aucune
    ? "Aucune image : lancez « npm run pictos » pour les télécharger."
    : "Pas de plan pour ce mode.";
}

function afficheLaRotation() {
  if (fiche === undefined) return;
  const { cle, sujet } = fiche;
  const lignes = creneauxDe(cle)
    .filter((c) => sujet === "general" || c.regle === sujet)
    .map((c) => {
      const quand = Date.parse(c.debut) <= Date.now() ? `En jeu jusqu'à ${heureCourte(c.fin)}` : `À partir de ${heureCourte(c.debut)}`;
      return el("p", "maps__en-jeu", `${quand} : ${c.lobbyNom}, ${c.regleNom}`);
    });
  elements.mapsRotation.replaceChildren(...lignes);
}

/**
 * Un bilan en tuiles : taux de victoire, note, K/A/M, meilleure arme.
 * @param {import("../../bilanDesMaps.ts").Bilan} bilan
 */
export function tuilesDuBilan(bilan) {
  const arme = bilan.meilleureArme;
  /** @type {[string, string, string?][]} */
  const chiffres = [
    [
      "de victoires",
      pct(bilan.victoires, bilan.victoires + bilan.defaites),
      `${bilan.victoires} V / ${bilan.defaites} D${bilan.parties < ECHANTILLON_MIN ? " : peu significatif" : ""}`,
    ],
  ];
  if (bilan.note !== undefined) chiffres.push(["note de performance", enNote(bilan.note)]);
  chiffres.push(["K/A/M par partie", kam(bilan.moyennes)]);
  if (arme !== undefined) {
    chiffres.push(["meilleure arme", arme.nom, `${pct(arme.victoires, arme.victoires + arme.defaites)} sur ${arme.parties} parties`]);
  }
  return tuiles(chiffres);
}

/** @param {readonly string[]} points */
export function listeDesPoints(points) {
  const liste = el("ul", "maps__points");
  liste.append(...points.map((point) => el("li", "", point)));
  return liste;
}

function afficheLeBilan() {
  if (fiche === undefined) return;
  const { cle, sujet } = fiche;
  if (donnees.bilans === undefined) {
    elements.mapsBilan.replaceChildren(el("p", "maps__anglais", "Calcul du bilan…"));
    return;
  }
  const map = donnees.bilans[cle];
  const bilan = sujet === "general" ? map : map?.parMode.find((mode) => mode.cle === sujet);
  if (map === undefined || bilan === undefined) {
    elements.mapsBilan.replaceChildren(
      el("p", "maps__anglais", sujet === "general" ? "Jamais jouée." : "Jamais jouée dans ce mode."),
    );
    return;
  }
  /** @type {HTMLElement[]} */
  const morceaux = [tuilesDuBilan(bilan)];
  if ("aTravailler" in bilan) {
    const points = /** @type {import("../../bilanDesMaps.ts").BilanDeMode} */ (bilan).aTravailler;
    if (points.length > 0) morceaux.push(el("h4", "maps__titre", "À travailler"), listeDesPoints(points));
  } else {
    morceaux.push(el("h4", "maps__titre", "Par mode"), tableDeGroupes(map.parMode));
    const dernieres = el("ul", "maps__dernieres");
    for (const partie of map.dernieres) {
      const ligne = el("li");
      const quand = partie.debut === undefined ? "" : `${formateLaDate(partie.debut)} ${formateLHeure(partie.debut)}`;
      ligne.append(
        el("span", "", [quand, partie.mode, partie.resultat, partie.arme, partie.kam].filter(Boolean).join(" · ")),
        lienStatink("Voir", partie.url),
      );
      dernieres.append(ligne);
    }
    morceaux.push(el("h4", "maps__titre", "Dernières parties"), dernieres);
  }
  elements.mapsBilan.replaceChildren(...morceaux);
}

/* --- Les notes --- */

/** @type {ReturnType<typeof setTimeout> | undefined} */
let minuterie;

/** Ecrit tout de suite la note a l'ecran, si elle a change. */
function gardeLaNote() {
  clearTimeout(minuterie);
  if (fiche === undefined || !donnees.notesLues) return;
  const { cle, sujet } = fiche;
  const texte = elements.mapsNote.value;
  if (texte === noteDe(cle, sujet)) return;
  const mienne = fiche;
  enregistreLaNote(cle, sujet, texte)
    .then(() => {
      if (fiche === mienne && fiche.sujet === sujet) elements.mapsNoteEtat.textContent = "Enregistré.";
    })
    .catch((erreur) => dis(`Note non enregistrée : ${messageDe(erreur)}`));
}

elements.mapsNote.addEventListener("input", () => {
  elements.mapsNoteEtat.textContent = "";
  clearTimeout(minuterie);
  minuterie = setTimeout(gardeLaNote, 600);
});
elements.mapsNote.addEventListener("blur", gardeLaNote);

/* --- Lecture des donnees --- */

/** Refait ce qui est a l'ecran sans toucher a la note en cours de saisie. */
function rafraichis() {
  if (fiche === undefined) {
    aLaVue.get(vue)?.();
  } else {
    afficheLaRotation();
    afficheLeBilan();
  }
}

async function relisLesBilans() {
  perime = false;
  try {
    await lisLesBilans(/** @type {import("./mapsDonnees.js").Lieu} */ (elements.mapsLieu.value));
    rafraichis();
  } catch (erreur) {
    perime = true;
    dis(`Bilan indisponible : ${messageDe(erreur)}`);
  }
}

async function charge() {
  try {
    if (donnees.maps.length === 0) {
      donnees.maps = await api.listeDesMaps();
      rafraichis();
    }
  } catch (erreur) {
    dis(`Maps illisibles : ${messageDe(erreur)}`);
    return;
  }
  if (!donnees.notesLues) {
    lisLesNotes()
      .then(() => (fiche === undefined ? rafraichis() : afficheLaFiche()))
      .catch((erreur) => dis(messageDe(erreur)));
  }
  if (perime) void relisLesBilans();
  // Un plus : hors ligne, la grille se passe de la rotation. Gardee 10 min par le noyau.
  api
    .statistiquesRotation()
    .then((creneaux) => {
      donnees.creneaux = creneaux;
      rafraichis();
    })
    .catch(() => {});
}

elements.boutonMapsVueListe.addEventListener("click", () => montreLaVueDesMaps("liste"));
elements.boutonMapsVuePreparation.addEventListener("click", () => montreLaVueDesMaps("preparation"));
elements.boutonMapsVueTirage.addEventListener("click", () => montreLaVueDesMaps("tirage"));
quandLaVueSOuvre("liste", afficheLaGrille);
elements.mapsRecherche.addEventListener("input", afficheLaGrille);
elements.mapsTri.addEventListener("change", afficheLaGrille);
elements.mapsEnJeu.addEventListener("change", afficheLaGrille);
elements.mapsLieu.addEventListener("change", () => void relisLesBilans());
elements.boutonMapsRetour.addEventListener("click", fermeLaFiche);
aLOuvertureDe("maps", () => void charge());

/** @type {ReturnType<typeof setTimeout> | undefined} */
let relecture;
api.onHistoriqueProgress(() => {
  perime = true;
  // Une relecture de l'historique previent plusieurs fois : un seul calcul a la fin.
  clearTimeout(relecture);
  relecture = setTimeout(() => {
    if (ongletCourant() === "maps") void relisLesBilans();
  }, 1500);
});
