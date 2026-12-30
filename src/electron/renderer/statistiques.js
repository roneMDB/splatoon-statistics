/**
 * Onglet « Statistiques » : ce que l'historique dit sur une periode, calcule
 * par le processus principal (voir `src/statistiques.ts`), plus la rotation en
 * cours et les comptes du club.
 *
 * Couleurs : la victoire et la defaite gardent celles de toute l'application
 * (`--victoire`, `--defaite`) ; un taux de victoire se lit sur une echelle qui
 * va de l'une a l'autre en passant par un gris neutre a 50 %. Les nombres
 * restent dans la couleur du texte ; chaque graphique a sa table ou ses
 * valeurs ecrites a cote.
 */

import { api, bandeau, cacheLesBandeaux, elements, messageDe } from "./elements.js";
import { aLOuvertureDe, ongletCourant } from "./onglets.js";

/** @typedef {import("../statistiquesHandler.ts").EcranDesStatistiques} Ecran */
/** @typedef {import("../../statistiques.ts").Groupe} Groupe */
/** @typedef {import("../../statistiques.ts").Moyennes} Moyennes */

/** Parties au-dessous desquelles un taux n'est pas mis en avant. */
const ECHANTILLON_MIN = 5;

/** @typedef {import("../statistiquesHandler.ts").Filtres} Filtres */

/** Ce que l'ecran filtre ; un critere absent : tout. */
/** @type {Filtres} */
let filtres = { periode: "30" };

/** Les listes de criteres (hors periode), par nom de filtre. */
const LISTES = /** @type {const} */ ([
  ["type", elements.statsType],
  ["mode", elements.statsMode],
  ["stage", elements.statsStage],
  ["arme", elements.statsArme],
]);

/** Vrai quand l'historique a change depuis le dernier calcul. */
let perime = true;

/** Le club deja lu, garde le temps de l'ouverture. */
/** @type {import("../statistiquesHandler.ts").CompteDuClub[] | undefined} */
let clubLu;

/**
 * Un element, sa classe et son texte.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} balise
 * @param {string} [classe]
 * @param {string} [texte]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function el(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  if (texte !== undefined) element.textContent = texte;
  return element;
}

/** @param {number} nombre */
export const fr = (nombre) => nombre.toLocaleString("fr-FR");

/** @param {number} partie @param {number} total */
export const pct = (partie, total) => (total === 0 ? "—" : `${Math.round((partie / total) * 100)} %`);

/** Une note de performance, a deux decimales. @param {number} note */
export const enNote = (note) => note.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** @param {{ victoires: number; defaites: number }} g */
export const taux = (g) => (g.victoires + g.defaites === 0 ? undefined : g.victoires / (g.victoires + g.defaites));

/**
 * Couleur d'un taux de victoire : defaite (0) -> gris (0,5) -> victoire (1).
 * @param {number | undefined} valeur
 */
export function couleurDuTaux(valeur) {
  if (valeur === undefined) return "transparent";
  const ecart = Math.min(1, Math.abs(valeur - 0.5) * 2);
  const pole = valeur >= 0.5 ? "var(--victoire)" : "var(--defaite)";
  return `color-mix(in oklab, ${pole} ${Math.round(15 + ecart * 70)}%, var(--fond-panneau))`;
}

/**
 * Une carte de l'ecran : un titre, une phrase qui dit ce qu'elle montre.
 * @param {string} titre
 * @param {string} [aide]
 * @param {string} [classe]
 */
function carte(titre, aide, classe) {
  const section = el("section", `stats__carte${classe ? ` ${classe}` : ""}`);
  section.append(el("h3", "stats__titre", titre));
  if (aide) section.append(el("p", "stats__aide", aide));
  return section;
}

/**
 * Une barre victoires/defaites, proportionnelle, avec le bilan au survol.
 * @param {{ victoires: number; defaites: number; parties: number }} g
 */
function barreVD(g) {
  const barre = el("span", "stats__barre-vd");
  barre.title = `${g.victoires} victoires, ${g.defaites} défaites sur ${g.parties} parties`;
  // Un segment vide n'est pas dessine : sa place de 2 px mentirait.
  for (const [classe, nombre] of /** @type {const} */ ([
    ["stats__barre-v", g.victoires],
    ["stats__barre-d", g.defaites],
  ])) {
    if (nombre <= 0) continue;
    const segment = el("span", classe);
    segment.style.flexGrow = String(nombre);
    barre.append(segment);
  }
  return barre;
}

/**
 * Une table : en-tetes, puis des lignes de cellules (texte ou element).
 * @param {string[]} entetes
 * @param {(string | Node)[][]} lignes
 * @param {{ numeriques?: number[] }} [options]
 */
function table(entetes, lignes, options = {}) {
  const t = el("table", "stats__table");
  const tete = el("tr");
  entetes.forEach((entete, indice) => {
    const th = el("th", options.numeriques?.includes(indice) ? "stats__nombre" : "", entete);
    th.scope = "col";
    tete.append(th);
  });
  t.append(el("thead"), el("tbody"));
  /** @type {HTMLElement} */ (t.tHead).append(tete);
  for (const ligne of lignes) {
    const tr = el("tr");
    ligne.forEach((cellule, indice) => {
      const td = el("td", options.numeriques?.includes(indice) ? "stats__nombre" : "");
      td.append(cellule);
      tr.append(td);
    });
    /** @type {HTMLElement} */ (t.tBodies[0]).append(tr);
  }
  // Trop etroite pour sa carte, la table defile plutot que de deborder.
  const defile = el("div", "stats__defile");
  defile.append(t);
  return defile;
}

/** @param {Moyennes} m */
export const kam = (m) => `${fr(m.kill)}/${fr(m.assist)}/${fr(m.death)}`;

/**
 * Table d'un regroupement (mode, stage, arme, lobby), les plus joues d'abord.
 * @param {Groupe[]} groupes
 * @param {number} [max]
 */
export function tableDeGroupes(groupes, max = 12) {
  return table(
    ["", "", "V-D", "%", "K/A/M", "Spé", "Spé/min"],
    groupes.slice(0, max).map((g) => {
      const pourcentage = el("span", g.parties < ECHANTILLON_MIN ? "stats__faible" : "", pct(g.victoires, g.victoires + g.defaites));
      if (g.parties < ECHANTILLON_MIN) pourcentage.title = `Moins de ${ECHANTILLON_MIN} parties : peu significatif`;
      return [
        g.nom,
        barreVD(g),
        `${g.victoires}-${g.defaites}`,
        pourcentage,
        kam(g.moyennes),
        fr(g.moyennes.special),
        g.specialParMinute === undefined ? "—" : fr(g.specialParMinute),
      ];
    }),
    { numeriques: [2, 3, 4, 5, 6] },
  );
}

/**
 * Tuiles de chiffres cles.
 * @param {[string, string, string?][]} tuiles libelle, valeur, precision
 */
export function tuiles(tuiles) {
  const rangee = el("div", "stats__tuiles");
  for (const [libelle, valeur, precision] of tuiles) {
    const tuile = el("div", "stats__tuile");
    tuile.append(el("span", "stats__tuile-valeur", valeur), el("span", "stats__tuile-libelle", libelle));
    if (precision) tuile.append(el("span", "stats__tuile-precision", precision));
    rangee.append(tuile);
  }
  return rangee;
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * Courbe simple d'une serie de valeurs, avec ses points et leur valeur au
 * survol. Une seule echelle ; `bornes` fixe l'axe (0-100 pour un pourcentage).
 * Un point `faible` (petit echantillon) est dessine en creux. Avec des
 * `tendance`, une seconde ligne les relie et la premiere s'efface derriere.
 * @param {{ valeur: number; titre: string; faible?: boolean; tendance?: number | undefined }[]} points
 * @param {{ min: number; max: number; reference?: number; graduations?: number[]; format: (v: number) => string }} axe
 */
function courbe(points, axe) {
  return fluide((largeur) => dessineLaCourbe(points, axe, largeur));
}

/**
 * Un graphique a la largeur de son conteneur : redessine quand elle change,
 * pour que textes et points gardent leur taille au lieu d'etre etires.
 * @param {(largeur: number) => SVGElement} dessine
 */
function fluide(dessine) {
  const boite = el("div", "stats__graphique");
  let derniere = 0;
  new ResizeObserver(([entree]) => {
    const largeur = Math.round(entree?.contentRect.width ?? 0);
    if (largeur <= 0 || largeur === derniere) return;
    derniere = largeur;
    boite.replaceChildren(dessine(largeur));
  }).observe(boite);
  return boite;
}

/**
 * @param {{ valeur: number; titre: string; faible?: boolean; tendance?: number | undefined }[]} points
 * @param {{ min: number; max: number; reference?: number; graduations?: number[]; format: (v: number) => string }} axe
 * @param {number} largeur en pixels
 */
function dessineLaCourbe(points, axe, largeur) {
  const hauteur = 170;
  const marge = { gauche: 34, droite: 10, haut: 10, bas: 18 };
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${largeur} ${hauteur}`);
  svg.setAttribute("class", "stats__courbe");
  svg.setAttribute("role", "img");
  const x = (/** @type {number} */ i) =>
    marge.gauche + (points.length <= 1 ? 0 : (i / (points.length - 1)) * (largeur - marge.gauche - marge.droite));
  const y = (/** @type {number} */ v) =>
    marge.haut + (1 - (v - axe.min) / (axe.max - axe.min || 1)) * (hauteur - marge.haut - marge.bas);

  const graduations = axe.graduations ?? [axe.min, (axe.min + axe.max) / 2, axe.max];
  for (const graduation of graduations) {
    const ligne = document.createElementNS(SVG, "line");
    ligne.setAttribute("x1", String(marge.gauche));
    ligne.setAttribute("x2", String(largeur - marge.droite));
    ligne.setAttribute("y1", String(y(graduation)));
    ligne.setAttribute("y2", String(y(graduation)));
    ligne.setAttribute("class", graduation === axe.reference ? "stats__courbe-reference" : "stats__courbe-grille");
    const texte = document.createElementNS(SVG, "text");
    texte.setAttribute("x", String(marge.gauche - 6));
    texte.setAttribute("y", String(y(graduation) + 4));
    texte.setAttribute("class", "stats__courbe-graduation");
    texte.textContent = axe.format(graduation);
    svg.append(ligne, texte);
  }
  if (axe.reference !== undefined && !graduations.includes(axe.reference)) {
    const ligne = document.createElementNS(SVG, "line");
    ligne.setAttribute("x1", String(marge.gauche));
    ligne.setAttribute("x2", String(largeur - marge.droite));
    ligne.setAttribute("y1", String(y(axe.reference)));
    ligne.setAttribute("y2", String(y(axe.reference)));
    ligne.setAttribute("class", "stats__courbe-reference");
    svg.append(ligne);
  }

  const trace = document.createElementNS(SVG, "polyline");
  trace.setAttribute("points", points.map((p, i) => `${x(i)},${y(p.valeur)}`).join(" "));
  trace.setAttribute("class", "stats__courbe-trace");
  svg.append(trace);
  const tendance = points.flatMap((p, i) => (p.tendance === undefined ? [] : [`${x(i)},${y(p.tendance)}`]));
  if (tendance.length > 1) svg.classList.add("stats__courbe--avec-tendance");
  // Serres, les points se toucheraient : ils retrecissent, et leur cible avec eux.
  const ecart = (largeur - marge.gauche - marge.droite) / Math.max(1, points.length - 1);
  points.forEach((p, i) => {
    // Une cible plus large que le point, pour le survol.
    const groupe = document.createElementNS(SVG, "g");
    const cible = document.createElementNS(SVG, "circle");
    cible.setAttribute("cx", String(x(i)));
    cible.setAttribute("cy", String(y(p.valeur)));
    cible.setAttribute("r", String(Math.max(4, Math.min(10, ecart / 2))));
    cible.setAttribute("class", "stats__courbe-cible");
    const point = document.createElementNS(SVG, "circle");
    point.setAttribute("cx", String(x(i)));
    point.setAttribute("cy", String(y(p.valeur)));
    point.setAttribute("r", ecart < 10 ? "2.5" : "4");
    point.setAttribute("class", `stats__courbe-point${p.faible ? " stats__courbe-point--faible" : ""}`);
    const titre = document.createElementNS(SVG, "title");
    titre.textContent = p.titre;
    groupe.append(cible, point, titre);
    svg.append(groupe);
  });
  if (tendance.length > 1) {
    // Par-dessus les points, mais sans leur prendre le survol.
    svg.append(svgEl("polyline", { points: tendance.join(" "), class: "stats__courbe-tendance" }));
  }
  return svg;
}

/**
 * Un element SVG et ses attributs.
 * @param {string} balise
 * @param {Record<string, string | number>} attributs
 */
function svgEl(balise, attributs) {
  const element = document.createElementNS(SVG, balise);
  for (const [nom, valeur] of Object.entries(attributs)) element.setAttribute(nom, String(valeur));
  return element;
}

/**
 * Une barre dont seul le haut est arrondi : la base reste posee sur l'axe.
 * @param {number} x @param {number} y @param {number} largeur @param {number} hauteur
 */
function hautArrondi(x, y, largeur, hauteur) {
  const r = Math.min(4, largeur / 2, hauteur);
  return `M${x},${y + hauteur}V${y + r}Q${x},${y} ${x + r},${y}H${x + largeur - r}Q${x + largeur},${y} ${x + largeur},${y + r}V${y + hauteur}Z`;
}

/**
 * Colonnes victoires/defaites empilees, une par jour : victoires sur l'axe,
 * defaites au-dessus, 2 px de fond entre les deux. Le detail au survol.
 * @param {Groupe[]} jours
 */
function colonnesVD(jours) {
  return fluide((largeur) => dessineLesColonnes(jours, largeur));
}

/** @param {Groupe[]} jours @param {number} largeur en pixels */
function dessineLesColonnes(jours, largeur) {
  const hauteur = 190;
  const marge = { gauche: 34, droite: 10, haut: 10, bas: 20 };
  const svg = svgEl("svg", { viewBox: `0 0 ${largeur} ${hauteur}`, class: "stats__courbe", role: "img" });
  const max = Math.max(1, ...jours.map((g) => g.parties));
  // Une graduation ronde : 5, 10, 20...
  const pas = [1, 2, 5, 10, 20, 25, 50, 100].find((p) => max / p <= 4) ?? Math.ceil(max / 4);
  const haut = Math.ceil(max / pas) * pas;
  const utile = hauteur - marge.haut - marge.bas;
  const y = (/** @type {number} */ v) => marge.haut + (1 - v / haut) * utile;
  for (let graduation = 0; graduation <= haut; graduation += pas) {
    svg.append(
      svgEl("line", { x1: marge.gauche, x2: largeur - marge.droite, y1: y(graduation), y2: y(graduation), class: "stats__courbe-grille" }),
    );
    const texte = svgEl("text", { x: marge.gauche - 6, y: y(graduation) + 4, class: "stats__courbe-graduation" });
    texte.textContent = String(graduation);
    svg.append(texte);
  }
  const place = (largeur - marge.gauche - marge.droite) / jours.length;
  const epaisseur = Math.max(3, Math.min(24, place * 0.7));
  // Pas plus d'une dizaine de dates sous l'axe.
  const tousLes = Math.ceil(jours.length / Math.max(4, Math.floor(largeur / 60)));
  jours.forEach((g, i) => {
    const x = marge.gauche + i * place + (place - epaisseur) / 2;
    const groupe = svgEl("g", { class: "stats__colonne" });
    groupe.append(svgEl("rect", { x: marge.gauche + i * place, y: marge.haut, width: place, height: utile, class: "stats__courbe-cible" }));
    const hV = (g.victoires / haut) * utile;
    const hD = (g.defaites / haut) * utile;
    const ecart = hV > 0 && hD > 0 ? 2 : 0;
    if (hV > 0) {
      const yV = y(0) - hV;
      groupe.append(
        hD > 0
          ? svgEl("rect", { x, y: yV, width: epaisseur, height: hV, class: "stats__colonne-v" })
          : svgEl("path", { d: hautArrondi(x, yV, epaisseur, hV), class: "stats__colonne-v" }),
      );
    }
    if (hD > 0) {
      const yD = y(0) - hV - ecart - hD;
      groupe.append(svgEl("path", { d: hautArrondi(x, yD, epaisseur, hD), class: "stats__colonne-d" }));
    }
    const titre = svgEl("title", {});
    titre.textContent = `${jourEnClair(g.cle)} : ${g.parties} parties · ${g.victoires} V / ${g.defaites} D (${pct(g.victoires, g.victoires + g.defaites)}) · K/A/M ${kam(g.moyennes)}`;
    groupe.append(titre);
    if (i % tousLes === 0) {
      const date = svgEl("text", { x: x + epaisseur / 2, y: hauteur - 6, class: "stats__courbe-graduation stats__graduation-x" });
      date.textContent = jourCourt(g.cle);
      groupe.append(date);
    }
    svg.append(groupe);
  });
  return svg;
}

/** `AAAA-MM-JJ` lu comme un jour local. @param {string} cle */
const jourLocal = (cle) => {
  const [annee, mois, jour] = cle.split("-").map(Number);
  return new Date(annee ?? 1970, (mois ?? 1) - 1, jour ?? 1);
};
/** @param {string} cle */
const jourCourt = (cle) => jourLocal(cle).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
/** @param {string} cle */
const jourEnClair = (cle) => jourLocal(cle).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });

/** Les rangs anarchie du plus bas au plus haut, avant S+0. */
const RANGS = ["C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+", "S"];

/**
 * Un rang (« A+ », « S+12 ») sur une echelle continue : C- vaut 0, S vaut 9,
 * S+n vaut 10 + n. Inconnu : undefined.
 * @param {string} rang
 */
function echelonDuRang(rang) {
  const splus = /^S\+(\d*)$/.exec(rang);
  if (splus) return 10 + Number(splus[1]);
  const indice = RANGS.indexOf(rang);
  return indice < 0 ? undefined : indice;
}

/** @param {number} echelon */
const rangDeLEchelon = (echelon) => (echelon >= 10 ? `S+${echelon - 10}` : (RANGS[echelon] ?? ""));

/**
 * Ecarts a la moyenne du lobby, en barres qui partent du centre : a droite
 * quand c'est mieux que le lobby, a gauche quand c'est moins bien (les morts
 * comptent a l'envers). Couleur et sens disent la meme chose, le texte aussi.
 * @param {{ libelle: string; moi: number; tous: number; moinsCestMieux?: boolean }[]} lignes
 */
function ecartsAuLobby(lignes) {
  const bloc = el("div", "stats__ecarts");
  const relatifs = lignes.map((l) => (l.tous === 0 ? 0 : (l.moi - l.tous) / l.tous));
  const borne = Math.max(0.1, ...relatifs.map(Math.abs));
  lignes.forEach((l, i) => {
    const relatif = /** @type {number} */ (relatifs[i]);
    const mieux = l.moinsCestMieux ? relatif < 0 : relatif > 0;
    const pourcent = Math.round(relatif * 100);
    const ligne = el("div", "stats__ecart");
    ligne.title = `${l.libelle} : toi ${fr(l.moi)}, lobby ${fr(l.tous)}`;
    const piste = el("span", "stats__ecart-piste");
    const barre = el("span", `stats__ecart-barre ${pourcent === 0 ? "" : mieux ? "stats__ecart-barre--mieux" : "stats__ecart-barre--moins"}`);
    const part = Math.abs(relatif) / borne / 2;
    // Mieux a droite, moins bien a gauche, quel que soit le signe brut.
    barre.style.width = `${(part * 100).toFixed(1)}%`;
    if (mieux) barre.style.left = "50%";
    else barre.style.right = "50%";
    piste.append(barre);
    ligne.append(
      el("span", "stats__ecart-libelle", l.libelle),
      piste,
      el("span", "stats__ecart-valeur", `${pourcent > 0 ? "+" : ""}${pourcent} %`),
    );
    bloc.append(ligne);
  });
  return bloc;
}

/** @param {string} iso */
const dateCourte = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });

/** Une date avec l'annee si elle n'est pas l'annee en cours. @param {string} iso */
const dateDatee = (iso) =>
  new Date(iso).getFullYear() === new Date().getFullYear() ? dateCourte(iso) : new Date(iso).toLocaleDateString("fr-FR");

/** @param {string} iso */
export const heureCourte = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/**
 * Un bouton qui ouvre une page stat.ink.
 * @param {string} texte
 * @param {string} url
 */
export function lienStatink(texte, url) {
  const bouton = el("button", "bouton--discret stats__lien", texte);
  bouton.type = "button";
  bouton.title = "Ouvrir sur stat.ink";
  bouton.addEventListener("click", () => void api.openExternal(url).catch(() => {}));
  return bouton;
}

/** @param {Ecran} ecran */
function carteBilan(ecran) {
  const { global, lobby, issues } = ecran.stats;
  const retenus = resumeDesFiltres();
  const c = carte(
    "Bilan",
    (ecran.stats.du === undefined
      ? "Aucune partie sur la période."
      : `Du ${dateDatee(ecran.stats.du)} au ${dateDatee(ecran.stats.au ?? ecran.stats.du)}.`) +
      (retenus === "" ? "" : ` Filtré : ${retenus}.`),
    "stats__carte--large",
  );
  c.append(
    tuiles([
      ["parties", fr(global.parties), `${global.victoires} V · ${global.defaites} D`],
      ["de victoires", pct(global.victoires, global.victoires + global.defaites)],
      ["K/A/M par partie", kam(global.moyennes), `lobby : ${kam(lobby.tous)}`],
      ["spéciaux par partie", fr(global.moyennes.special), `lobby : ${fr(lobby.tous.special)}`],
      ...(global.specialParMinute === undefined
        ? []
        : /** @type {[string, string, string?][]} */ ([
            [
              "spéciaux par minute",
              fr(global.specialParMinute),
              lobby.specialParMinute === undefined ? undefined : `lobby : ${fr(lobby.specialParMinute.tous)}`,
            ],
          ])),
      ["points d'encrage", fr(global.moyennes.inked), `lobby : ${fr(lobby.tous.inked)}`],
      ...(lobby.rangDansLEquipe === undefined
        ? []
        : /** @type {[string, string, string][]} */ ([["rang moyen dans l'équipe", `${fr(lobby.rangDansLEquipe)}ᵉ`, "sur 4"]])),
      ["victoires par KO", fr(issues.victoiresParKo), `défaites par KO : ${issues.defaitesParKo}`],
      [
        "parties serrées gagnées",
        pct(issues.serrees.victoires, issues.serrees.parties),
        `${issues.serrees.victoires} sur ${issues.serrees.parties}`,
      ],
      ...(issues.dureeMoyenne === undefined
        ? []
        : /** @type {[string, string][]} */ ([
            ["durée moyenne", `${Math.floor(issues.dureeMoyenne / 60)} min ${String(issues.dureeMoyenne % 60).padStart(2, "0")}`],
          ])),
    ]),
  );
  return c;
}

/** @param {import("../../rotation.ts").CreneauDeRotation[]} creneaux */
function carteRotation(creneaux) {
  const c = carte("Rotation en cours", "Ce qui est en jeu, et ton bilan dans ce mode sur chaque stage (toute la base).", "stats__carte--large");
  if (creneaux.length === 0) {
    c.append(el("p", "stats__vide", "Rotation indisponible."));
    return c;
  }
  const liste = el("div", "stats__rotation");
  for (const creneau of creneaux) {
    const bloc = el("div", "stats__creneau");
    const maintenant = Date.now();
    const enCours = Date.parse(creneau.debut) <= maintenant;
    bloc.append(
      el(
        "p",
        "stats__creneau-tete",
        `${creneau.lobbyNom} · ${creneau.regleNom} · ${enCours ? `jusqu'à ${heureCourte(creneau.fin)}` : `à ${heureCourte(creneau.debut)}`}`,
      ),
    );
    if (creneau.bilanDuMode !== undefined) {
      bloc.append(
        el(
          "p",
          "stats__creneau-mode",
          `Dans ce mode : ${creneau.bilanDuMode.victoires}-${creneau.bilanDuMode.defaites} (${pct(creneau.bilanDuMode.victoires, creneau.bilanDuMode.victoires + creneau.bilanDuMode.defaites)})`,
        ),
      );
    }
    for (const stage of creneau.stages) {
      const ligne = el("p", "stats__creneau-stage");
      const bilan = stage.bilan;
      const pastille = el("span", "stats__pastille");
      pastille.style.background = couleurDuTaux(bilan === undefined ? undefined : taux(bilan));
      ligne.append(
        pastille,
        el("span", "", stage.nom),
        el(
          "span",
          "stats__creneau-bilan",
          bilan === undefined ? "jamais joué" : `${bilan.victoires}-${bilan.defaites} · ${pct(bilan.victoires, bilan.victoires + bilan.defaites)}`,
        ),
      );
      bloc.append(ligne);
    }
    if (!enCours) bloc.classList.add("stats__creneau--suivant");
    liste.append(bloc);
  }
  c.append(liste);
  return c;
}

/** @param {Ecran} ecran */
function carteGrille(ecran) {
  const { modes, stages, cases } = ecran.stats.grille;
  const c = carte(
    "Mode × stage",
    "Taux de victoire par combinaison : rose, ça coûte ; jaune, ça tient ; gris, à l'équilibre. Les cases pâles ont moins de 5 parties.",
    "stats__carte--large",
  );
  if (cases.length === 0) {
    c.append(el("p", "stats__vide", "Pas assez de parties."));
    return c;
  }
  const parCle = new Map(cases.map((g) => [g.cle, g]));
  const t = el("table", "stats__grille");
  const tete = el("tr");
  tete.append(el("th"));
  for (const mode of modes) {
    const th = el("th", "", mode.nom);
    th.scope = "col";
    tete.append(th);
  }
  t.append(tete);
  for (const stage of stages) {
    const tr = el("tr");
    const th = el("th", "", stage.nom);
    th.scope = "row";
    tr.append(th);
    for (const mode of modes) {
      const g = parCle.get(`${mode.cle}|${stage.cle}`);
      const td = el("td", "stats__case", g === undefined ? "" : `${g.victoires}-${g.defaites}`);
      if (g !== undefined) {
        td.style.background = couleurDuTaux(taux(g));
        if (g.parties < ECHANTILLON_MIN) td.classList.add("stats__case--faible");
        td.title = `${mode.nom} — ${stage.nom} : ${g.victoires} V, ${g.defaites} D (${pct(g.victoires, g.victoires + g.defaites)}), K/A/M ${kam(g.moyennes)}`;
      }
      tr.append(td);
    }
    t.append(tr);
  }
  const defile = el("div", "stats__defile");
  defile.append(t);
  c.append(defile);
  return c;
}

/** @param {Ecran} ecran */
function carteSeries(ecran) {
  const series = ecran.stats.series.filter((s) => s.parties >= 3).slice(-30);
  const c = carte(
    "Série après série",
    "Chaque point est une série (3 parties au moins, séparées de moins de 30 min). Survole un point pour son détail.",
    "stats__carte--large",
  );
  if (series.length < 2) {
    c.append(el("p", "stats__vide", "Il faut au moins deux séries de 3 parties."));
    return c;
  }
  const titre = (/** @type {typeof series[number]} */ s) =>
    `${dateCourte(s.debut)} ${heureCourte(s.debut)} · ${s.parties} parties · ${s.victoires} V / ${s.defaites} D · K/A/M ${kam(s.moyennes)} · ${fr(s.moyennes.special)} spé${s.specialParMinute === undefined ? "" : ` (${fr(s.specialParMinute)}/min)`}`;
  c.append(el("p", "stats__sous-titre", "% de victoires"));
  c.append(
    courbe(
      series.map((s) => ({ valeur: (s.victoires / Math.max(1, s.victoires + s.defaites)) * 100, titre: titre(s) })),
      { min: 0, max: 100, reference: 50, format: (v) => `${Math.round(v)}` },
    ),
  );
  const morts = series.map((s) => s.moyennes.death);
  c.append(el("p", "stats__sous-titre", "Morts par partie"));
  c.append(
    courbe(
      series.map((s) => ({ valeur: s.moyennes.death, titre: titre(s) })),
      { min: 0, max: Math.max(1, Math.ceil(Math.max(...morts))), format: (v) => fr(Math.round(v * 10) / 10) },
    ),
  );
  return c;
}

/** @typedef {import("../../statistiques.ts").SuiviDeLaNote} SuiviDeLaNote */

/** Periode propre a la carte de la note ; `undefined` : celle des filtres. */
/** @type {Filtres["periode"] | undefined} */
let periodeDeLaNote;

/** Les dates saisies sur la carte, gardees quand l'ecran se recalcule. */
const datesDeLaNote = { du: "", au: "" };

/**
 * Ma note de performance (methode de Splatelo) : serie apres serie, puis par
 * arme et par mode, sur sa propre periode si on en choisit une.
 * @param {Ecran} ecran
 */
function carteNote(ecran) {
  const c = carte(
    "Note de performance",
    "Ce que tu as fait, comparé à ce qu'on attend de ton arme : 1 est sa moyenne. Méthode et facteurs de Splatelo, recalculés avec les critères du moment.",
    "stats__carte--large",
  );
  const corps = el("div", "stats__note");

  const choix = el("select");
  choix.setAttribute("aria-label", "Période de la note");
  const commeLesFiltres = el("option", "", `Comme les filtres (${libelleDeLaPeriode()})`);
  commeLesFiltres.value = "";
  // Les memes periodes que les filtres, dates comprises.
  choix.append(commeLesFiltres, ...[...elements.statsPeriode.options].map((option) => {
    const copie = el("option", "", option.text);
    copie.value = option.value;
    return copie;
  }));
  choix.value = periodeDeLaNote === undefined ? "" : typeof periodeDeLaNote === "string" ? periodeDeLaNote : "dates";

  const dates = el("div", "stats__dates");
  dates.hidden = choix.value !== "dates";
  const [du, au] = /** @type {const} */ (["du", "au"]).map((borne) => {
    const champ = el("input");
    champ.type = "datetime-local";
    champ.value = datesDeLaNote[borne];
    champ.title = borne === "du" ? "Du" : "Au (laisser vide : jusqu'à maintenant)";
    champ.setAttribute("aria-label", borne === "du" ? "Note : du" : "Note : au");
    champ.addEventListener("change", () => {
      datesDeLaNote[borne] = champ.value;
      surLesDatesDeLaNote();
    });
    return champ;
  });
  dates.append(/** @type {Node} */ (du), el("span", "", "→"), /** @type {Node} */ (au));

  // Seule la derniere periode demandee s'affiche, quel que soit l'ordre des reponses.
  let demande = 0;
  const relis = () => {
    demande += 1;
    const laMienne = demande;
    if (periodeDeLaNote === undefined) {
      corps.replaceChildren(...suiviEnClair(ecran.note));
      return;
    }
    void api
      .statistiquesNote({ ...ecran.filtres, periode: periodeDeLaNote })
      .then((note) => {
        if (laMienne === demande) corps.replaceChildren(...suiviEnClair(note));
      })
      .catch((erreur) => {
        if (laMienne === demande) corps.replaceChildren(el("p", "stats__erreur", messageDe(erreur)));
      });
  };
  const surLesDatesDeLaNote = () => {
    const bornes = bornesSaisies(datesDeLaNote.du, datesDeLaNote.au);
    if (bornes === undefined) return;
    if (bornes.au <= bornes.du) {
      demande += 1;
      corps.replaceChildren(el("p", "stats__erreur", "La fin doit venir après le début."));
      return;
    }
    periodeDeLaNote = bornes;
    relis();
  };
  choix.addEventListener("change", () => {
    dates.hidden = choix.value !== "dates";
    if (choix.value === "dates") {
      du?.focus();
      surLesDatesDeLaNote();
      return;
    }
    periodeDeLaNote = choix.value === "" ? undefined : /** @type {Filtres["periode"]} */ (choix.value);
    relis();
  });

  const barre = el("div", "stats__note-periode");
  const etiquette = el("label", "stats__filtre");
  etiquette.append(el("span", "", "Période"), choix);
  barre.append(etiquette, dates);
  c.append(barre, corps);
  relis();
  return c;
}

/**
 * La legende de la courbe, ou pourquoi la moyenne glissante manque.
 * @param {boolean} avecTendance
 */
function legendeDeLaNote(avecTendance) {
  if (!avecTendance) {
    return el("p", "stats__aide", "La moyenne glissante sur 10 séries apparaît à partir de 11 séries : choisis une période plus longue.");
  }
  const legende = el("p", "stats__legende");
  for (const [classe, texte] of /** @type {const} */ ([
    ["stats__legende-serie", "chaque série"],
    ["stats__legende-tendance", "moyenne glissante sur 10 séries"],
  ])) {
    const item = el("span", "stats__legende-item");
    item.append(el("span", `stats__legende-pastille ${classe}`), texte);
    legende.append(item);
  }
  return legende;
}

/**
 * Le suivi de la note : moyenne, courbe, puis par arme et par mode.
 * @param {SuiviDeLaNote | undefined} note
 * @returns {HTMLElement[]}
 */
function suiviEnClair(note) {
  if (note === undefined) {
    return [el("p", "stats__vide", "Aucune partie notée : pas de partie sur la période, ou critères de Splatelo pas encore lus (onglet Armes).")];
  }
  /** @type {HTMLElement[]} */
  const morceaux = [
    tuiles([["note moyenne", enNote(note.moyenne), `${fr(note.parties)} ${note.parties > 1 ? "parties notées" : "partie notée"}`]]),
  ];
  const series = note.parSerie;
  const [premiere, derniere] = [series[0], series.at(-1)];
  if (premiere === undefined || derniere === undefined || series.length < 2) {
    morceaux.push(el("p", "stats__vide", "Il faut au moins deux séries de 3 parties pour tracer la courbe."));
  } else {
    const notes = series.map((s) => s.note);
    // Au quart pres, 1 toujours visible.
    const min = Math.min(0.75, Math.floor(Math.min(...notes) * 4) / 4);
    const max = Math.max(1.25, Math.ceil(Math.max(...notes) * 4) / 4);
    const jour = (/** @type {string} */ iso) =>
      new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
    morceaux.push(
      el(
        "p",
        "stats__sous-titre",
        `Série après série : ${series.length} séries de 3 parties au moins, du ${jour(premiere.debut)} au ${jour(derniere.debut)}`,
      ),
      legendeDeLaNote(series.filter((s) => s.tendance !== undefined).length > 1),
      courbe(
        series.map((s) => ({
          valeur: s.note,
          tendance: s.tendance,
          titre: `${jour(s.debut)} ${heureCourte(s.debut)} · note ${enNote(s.note)} · ${s.parties} parties · ${s.victoires} V / ${s.defaites} D${s.tendance === undefined ? "" : ` · moyenne des 10 dernières séries ${enNote(s.tendance)}`}`,
        })),
        { min, max, reference: 1, graduations: [min, 1, max], format: enNote },
      ),
    );
  }
  const colonnes = el("div", "stats__colonnes");
  for (const [titre, groupes] of /** @type {const} */ ([
    ["Par arme", note.parArme],
    ["Par mode", note.parMode],
  ])) {
    const bloc = el("div");
    bloc.append(
      el("p", "stats__sous-titre", titre),
      table(
        ["", "Parties", "Note"],
        groupes.slice(0, 8).map((g) => {
          const valeur = el("span", g.parties < ECHANTILLON_MIN ? "stats__faible" : "", enNote(g.note));
          if (g.parties < ECHANTILLON_MIN) valeur.title = `Moins de ${ECHANTILLON_MIN} parties : peu significatif`;
          return [g.nom, fr(g.parties), valeur];
        }),
        { numeriques: [1, 2] },
      ),
    );
    colonnes.append(bloc);
  }
  morceaux.push(colonnes);
  return morceaux;
}

/** @param {Ecran} ecran */
function carteJours(ecran) {
  const jours = ecran.stats.parJour.slice(-60);
  const c = carte(
    "Jour après jour",
    "Les jours joués, jusqu'aux 60 derniers. Un point creux : moins de 5 parties ce jour-là. Survole une colonne ou un point pour son détail.",
    "stats__carte--large",
  );
  if (jours.length === 0) {
    c.append(el("p", "stats__vide", "Aucune partie sur la période."));
    return c;
  }
  const legende = el("p", "stats__legende");
  for (const [classe, texte] of /** @type {const} */ ([
    ["stats__legende-v", "victoires"],
    ["stats__legende-d", "défaites"],
  ])) {
    const item = el("span", "stats__legende-item");
    item.append(el("span", `stats__legende-pastille ${classe}`), texte);
    legende.append(item);
  }
  c.append(el("p", "stats__sous-titre", "Parties"), legende, colonnesVD(jours));
  const joues = jours.filter((g) => g.victoires + g.defaites > 0);
  if (joues.length >= 2) {
    c.append(el("p", "stats__sous-titre", "% de victoires"));
    c.append(
      courbe(
        joues.map((g) => ({
          valeur: (g.victoires / (g.victoires + g.defaites)) * 100,
          titre: `${jourEnClair(g.cle)} : ${pct(g.victoires, g.victoires + g.defaites)} (${g.victoires} V / ${g.defaites} D)${g.parties < ECHANTILLON_MIN ? " — peu significatif" : ""}`,
          faible: g.parties < ECHANTILLON_MIN,
        })),
        { min: 0, max: 100, reference: 50, format: (v) => `${Math.round(v)}` },
      ),
    );
  }
  return c;
}

/** @param {Ecran} ecran */
function carteFatigue(ecran) {
  const { parRang, parHeure } = ecran.stats.fatigue;
  const c = carte("Fatigue", "Ton taux de victoire selon la place de la partie dans la série, et selon l'heure.");
  c.append(tableDeGroupes(parRang));
  const heures = el("div", "stats__heures");
  const max = Math.max(1, ...parHeure.map((g) => g.parties));
  for (const g of parHeure) {
    const colonne = el("div", "stats__heure");
    const barre = el("span", "stats__heure-barre");
    barre.style.height = `${Math.round((g.parties / max) * 100)}%`;
    barre.style.background = couleurDuTaux(taux(g));
    colonne.title = `${g.nom} : ${g.parties} parties, ${g.victoires} V / ${g.defaites} D (${pct(g.victoires, g.victoires + g.defaites)})`;
    colonne.append(barre, el("span", "stats__heure-libelle", g.cle));
    heures.append(colonne);
  }
  if (parHeure.length > 0) {
    c.append(el("p", "stats__sous-titre", "Par heure de début (hauteur : parties ; couleur : taux de victoire)"), heures);
  }
  return c;
}

/** @param {Ecran} ecran */
function carteAdversaires(ecran) {
  const armes = ecran.stats.armesAdverses.filter((a) => a.parties >= ECHANTILLON_MIN);
  const c = carte(
    "Face à quoi tu perds",
    `Armes adverses rencontrées au moins ${ECHANTILLON_MIN} fois, de ton plus faible taux de victoire au meilleur.`,
  );
  if (armes.length === 0) {
    c.append(el("p", "stats__vide", "Pas assez de parties."));
    return c;
  }
  const triees = [...armes].sort((a, b) => a.victoires / a.parties - b.victoires / b.parties).slice(0, 10);
  c.append(
    table(
      ["Arme", "", "Parties", "%"],
      triees.map((a) => [
        a.nom,
        barreVD({ victoires: a.victoires, defaites: a.parties - a.victoires, parties: a.parties }),
        String(a.parties),
        pct(a.victoires, a.parties),
      ]),
      { numeriques: [2, 3] },
    ),
  );
  return c;
}

/** @param {Ecran} ecran */
function carteRecords(ecran) {
  const { records } = ecran.stats;
  const c = carte("Records", `Plus longue série de victoires : ${records.plusLongueSerieDeVictoires}.`);
  /** @type {(string | Node)[][]} */
  const lignes = [];
  for (const [cle, libelle] of /** @type {const} */ ([
    ["kill", "Kills"],
    ["assist", "Assistances"],
    ["special", "Spéciaux"],
    ["inked", "Points d'encrage"],
  ])) {
    const record = records[cle];
    if (record === undefined) continue;
    lignes.push([
      libelle,
      fr(record.valeur),
      `${record.mode} · ${record.stage}${record.date === undefined ? "" : ` · ${dateCourte(record.date)}`}`,
      lienStatink("stat.ink", record.url),
    ]);
  }
  if (lignes.length > 0) c.append(table(["", "", "", ""], lignes, { numeriques: [1] }));
  return c;
}

/**
 * Barres horizontales d'une seule serie, la plus longue d'abord : le nom, la
 * barre, la valeur ecrite.
 * @param {{ nom: string; valeur: number; titre?: string }[]} items
 */
function barresHorizontales(items) {
  const bloc = el("div", "stats__barres");
  const max = Math.max(1, ...items.map((i) => i.valeur));
  for (const item of items) {
    const ligne = el("div", "stats__barres-ligne");
    if (item.titre) ligne.title = item.titre;
    const piste = el("span", "stats__barres-piste");
    const barre = el("span", "stats__barres-barre");
    barre.style.width = `${((item.valeur / max) * 100).toFixed(1)}%`;
    piste.append(barre);
    ligne.append(el("span", "stats__barres-nom", item.nom), piste, el("span", "stats__barres-valeur", fr(item.valeur)));
    bloc.append(ligne);
  }
  return bloc;
}

/** @param {Ecran} ecran */
function carteMedailles(ecran) {
  const { medailles } = ecran.stats.records;
  const c = carte("Médailles", "Les médailles que tu gagnes le plus souvent sur la période.");
  if (medailles.length === 0) {
    c.append(el("p", "stats__vide", "Aucune médaille sur la période."));
    return c;
  }
  c.append(barresHorizontales(medailles.map((m) => ({ nom: m.nom, valeur: m.nombre, titre: `${m.nom} : ${m.nombre} fois` }))));
  return c;
}

/** @param {Ecran} ecran */
function carteRang(ecran) {
  const points = ecran.stats.rang;
  const c = carte("Rang et puissance", "Ton rang anarchie après chaque partie, et ta puissance X en Match X.");
  if (points.length === 0) {
    c.append(el("p", "stats__vide", "stat.ink n'a transmis ni rang ni puissance sur la période."));
    return c;
  }
  const dernierRang = points.findLast((p) => p.rang !== undefined);
  const x = points.filter((p) => p.xPower !== undefined);
  c.append(
    tuiles([
      ...(dernierRang?.rang === undefined
        ? []
        : /** @type {[string, string, string][]} */ ([["rang actuel", dernierRang.rang, dateCourte(dernierRang.date)]])),
      ...(x.length === 0
        ? []
        : /** @type {[string, string, string][]} */ ([
            ["puissance X", fr(/** @type {number} */ (x.at(-1)?.xPower)), `max : ${fr(Math.max(...x.map((p) => /** @type {number} */ (p.xPower))))}`],
          ])),
    ]),
  );
  const rangs = points
    .map((p) => ({ p, echelon: p.rang === undefined ? undefined : echelonDuRang(p.rang) }))
    .filter((r) => r.echelon !== undefined)
    .slice(-60);
  if (rangs.length >= 2) {
    const echelons = rangs.map((r) => /** @type {number} */ (r.echelon));
    const min = Math.max(0, Math.min(...echelons) - 1);
    const max = Math.max(...echelons) + 1;
    // Quatre ou cinq graduations entieres, lues comme des rangs.
    const pas = Math.max(1, Math.ceil((max - min) / 4));
    const graduations = [];
    for (let v = min; v <= max; v += pas) graduations.push(v);
    c.append(el("p", "stats__sous-titre", "Rang anarchie"));
    c.append(
      courbe(
        rangs.map((r) => ({ valeur: /** @type {number} */ (r.echelon), titre: `${dateCourte(r.p.date)} ${heureCourte(r.p.date)} : ${r.p.rang}` })),
        { min, max, graduations, format: rangDeLEchelon },
      ),
    );
  }
  if (x.length >= 2) {
    c.append(el("p", "stats__sous-titre", "Puissance X"));
    const valeurs = x.map((p) => /** @type {number} */ (p.xPower));
    const min = Math.floor(Math.min(...valeurs) / 50) * 50;
    const max = Math.ceil(Math.max(...valeurs) / 50) * 50;
    c.append(
      courbe(
        x.slice(-60).map((p) => ({ valeur: /** @type {number} */ (p.xPower), titre: `${dateCourte(p.date)} ${heureCourte(p.date)} : ${fr(/** @type {number} */ (p.xPower))}` })),
        { min, max: max === min ? min + 50 : max, format: (v) => fr(Math.round(v)) },
      ),
    );
  }
  return c;
}

/** @param {Ecran} ecran */
function carteCoequipiers(ecran) {
  const c = carte("Coéquipiers", "Les joueurs avec qui tu as joué au moins 3 fois, dans ton équipe.");
  const liste = ecran.stats.coequipiers.slice(0, 12);
  if (liste.length === 0) {
    c.append(el("p", "stats__vide", "Personne n'a joué 3 fois avec toi sur la période."));
    return c;
  }
  c.append(
    table(
      ["", "", "Parties", "V-D", "%"],
      liste.map((j) => [j.nom, barreVD(j), String(j.parties), `${j.victoires}-${j.defaites}`, pct(j.victoires, j.victoires + j.defaites)]),
      { numeriques: [2, 3, 4] },
    ),
  );
  return c;
}

/** @param {Ecran} ecran */
function carteLobby(ecran) {
  const { moi, tous } = ecran.stats.lobby;
  const c = carte("Ta place dans le lobby", "Tes moyennes par partie, face à celles des huit joueurs (toi compris).");
  c.append(
    table(
      ["", "Toi", "Lobby", "Écart"],
      /** @type {[keyof Moyennes, string][]} */ ([
        ["kill", "Kills"],
        ["assist", "Assistances"],
        ["death", "Morts"],
        ["special", "Spéciaux"],
        ["inked", "Encrage"],
      ]).map(([cle, libelle]) => {
        const ecart = Math.round((moi[cle] - tous[cle]) * 10) / 10;
        return [libelle, fr(moi[cle]), fr(tous[cle]), `${ecart > 0 ? "+" : ""}${fr(ecart)}`];
      }).concat(
        ecran.stats.lobby.specialParMinute === undefined
          ? []
          : [
              (() => {
                const { moi: m, tous: t } = /** @type {{ moi: number; tous: number }} */ (ecran.stats.lobby.specialParMinute);
                const ecart = Math.round((m - t) * 100) / 100;
                return ["Spéciaux / min", fr(m), fr(t), `${ecart > 0 ? "+" : ""}${fr(ecart)}`];
              })(),
            ],
      ),
      { numeriques: [1, 2, 3] },
    ),
  );
  c.append(el("p", "stats__sous-titre", "Écart au lobby (à droite : mieux que lui)"));
  c.append(
    ecartsAuLobby([
      { libelle: "Kills", moi: moi.kill, tous: tous.kill },
      { libelle: "Assistances", moi: moi.assist, tous: tous.assist },
      { libelle: "Morts", moi: moi.death, tous: tous.death, moinsCestMieux: true },
      { libelle: "Spéciaux", moi: moi.special, tous: tous.special },
      { libelle: "Encrage", moi: moi.inked, tous: tous.inked },
      ...(ecran.stats.lobby.specialParMinute === undefined
        ? []
        : [{ libelle: "Spé / min", moi: ecran.stats.lobby.specialParMinute.moi, tous: ecran.stats.lobby.specialParMinute.tous }]),
    ]),
  );
  return c;
}

/** @param {Ecran} ecran */
function carteObjectifs(ecran) {
  const c = carte(
    "Objectifs par arme",
    "Série après série, la part des parties où tous tes objectifs (réglages) sont tenus.",
  );
  const lignes = ecran.objectifs.slice(-15);
  if (lignes.length === 0) {
    c.append(el("p", "stats__vide", "Aucun objectif réglé, ou aucune partie jouée avec une arme qui en a."));
    return c;
  }
  c.append(
    table(
      ["Série", "", "Tenus", "%"],
      lignes.reverse().map((l) => [
        `${dateCourte(l.debut)} ${heureCourte(l.debut)}`,
        barreVD({ victoires: l.tenues, defaites: l.jugees - l.tenues, parties: l.jugees }),
        `${l.tenues} / ${l.jugees}`,
        pct(l.tenues, l.jugees),
      ]),
      { numeriques: [2, 3] },
    ),
  );
  return c;
}

/** @param {Ecran} ecran */
function carteSessions(ecran) {
  const { equipesAdverses, ressentis } = ecran.sessions;
  const c = carte("Sessions enregistrées", "Tirées de tes sessions (toutes périodes) : équipes adverses nommées et ressentis saisis.");
  if (equipesAdverses.length > 0) {
    c.append(el("p", "stats__sous-titre", "Contre chaque équipe"));
    c.append(
      table(
        ["Équipe", "", "Sessions", "Manches"],
        equipesAdverses.slice(0, 12).map((e) => [
          e.nom,
          barreVD({ victoires: e.victoires, defaites: e.defaites, parties: e.victoires + e.defaites }),
          String(e.sessions),
          `${e.victoires}-${e.defaites}`,
        ]),
        { numeriques: [2, 3] },
      ),
    );
  }
  if (ressentis.length > 0) {
    c.append(el("p", "stats__sous-titre", "Ressenti et résultat"));
    const liste = el("ul", "stats__ressentis");
    for (const r of ressentis.slice(0, 10)) {
      const li = el("li");
      li.append(
        el("span", "stats__ressenti-tete", `${dateCourte(r.date)}${r.nom ? ` · ${r.nom}` : ""} · ${r.victoires}-${r.defaites}`),
        el("span", "stats__ressenti-texte", r.ressenti),
      );
      liste.append(li);
    }
    c.append(liste);
  }
  if (equipesAdverses.length === 0 && ressentis.length === 0) {
    c.append(el("p", "stats__vide", "Aucune équipe adverse ni ressenti saisi dans tes sessions."));
  }
  return c;
}

/** @param {Ecran} ecran */
function carteSalmon(ecran) {
  const s = ecran.stats.salmon;
  const c = carte("Salmon Run", "Réussi : toutes les vagues passées (3, ou 5 en Extra-Bonus).", "stats__carte--large");
  if (s.jobs === 0) {
    c.append(el("p", "stats__vide", "Aucun Salmon Run sur la période."));
    return c;
  }
  c.append(
    tuiles([
      ["Salmon Run", fr(s.jobs), `${s.reussis} réussis`],
      ["de réussite", pct(s.reussis, s.jobs)],
      ["œufs d'or rapportés", fr(s.oeufs), `équipe : ${fr(s.oeufsDEquipe)}`],
      ["sauvetages", fr(s.sauvetages), `secouru : ${fr(s.secouru)}`],
      ["boss vaincus", fr(s.boss)],
    ]),
  );
  /** @param {import("../../statistiques.ts").GroupeSalmon[]} groupes */
  const tableSalmon = (groupes) =>
    table(
      ["", "", "Parties", "%", "Vagues", "Œufs"],
      groupes.slice(0, 10).map((g) => [
        g.nom,
        barreVD({ victoires: g.reussis, defaites: g.jobs - g.reussis, parties: g.jobs }),
        String(g.jobs),
        pct(g.reussis, g.jobs),
        fr(g.vagues),
        fr(g.oeufs),
      ]),
      { numeriques: [2, 3, 4, 5] },
    );
  const colonnes = el("div", "stats__colonnes");
  const parCarte = el("div");
  parCarte.append(el("p", "stats__sous-titre", "Par carte"), tableSalmon(s.parStage));
  const parArme = el("div");
  parArme.append(el("p", "stats__sous-titre", "Par arme reçue"), tableSalmon(s.parArme));
  colonnes.append(parCarte, parArme);
  c.append(colonnes);
  return c;
}

/** La carte du club : lue a la demande, la lecture coute un appel par compte. */
function carteClub() {
  const c = carte("Club", "Les comptes stat.ink du club (réglages), sur leurs 100 derniers matchs.", "stats__carte--large");
  const corps = el("div");
  const bouton = el("button", "bouton--discret", clubLu === undefined ? "Comparer les comptes du club" : "Relire");
  bouton.type = "button";
  const remplis = (/** @type {import("../statistiquesHandler.ts").CompteDuClub[]} */ comptes) => {
    if (comptes.length === 0) {
      corps.replaceChildren(el("p", "stats__vide", "Aucun compte du club dans les réglages (« Comptes du club »)."));
      bouton.hidden = true;
      return;
    }
    corps.replaceChildren(
      table(
        ["Compte", "", "V-D", "%", "K/A/M", "Mode", "Arme"],
        comptes.map((compte) =>
          compte.global === undefined
            ? [compte.compte, "", "", "", "", compte.erreur ?? "", ""]
            : [
                compte.compte,
                barreVD(compte.global),
                `${compte.global.victoires}-${compte.global.defaites}`,
                pct(compte.global.victoires, compte.global.victoires + compte.global.defaites),
                kam(compte.global.moyennes),
                compte.modePrefere ?? "",
                compte.armePreferee ?? "",
              ],
        ),
        { numeriques: [2, 3, 4] },
      ),
    );
  };
  bouton.addEventListener("click", () => {
    bouton.disabled = true;
    corps.replaceChildren(el("p", "stats__vide", "Lecture sur stat.ink…"));
    void api
      .statistiquesClub(clubLu !== undefined)
      .then((comptes) => {
        clubLu = comptes;
        remplis(comptes);
        bouton.textContent = "Relire";
      })
      .catch((erreur) => corps.replaceChildren(el("p", "stats__erreur", messageDe(erreur))))
      .finally(() => {
        bouton.disabled = false;
      });
  });
  if (clubLu !== undefined) remplis(clubLu);
  c.append(bouton, corps);
  return c;
}

/**
 * Une section : son etiquette, puis ses cartes. Les cartes larges prennent
 * toute la ligne ; les etroites qui se suivent vont dans un groupe, deux par
 * rangee au plus et de meme hauteur. Chaque section en aligne un nombre pair :
 * aucune case ne reste vide.
 * @param {string} titre
 * @param {HTMLElement[]} cartes
 * @returns {HTMLElement[]}
 */
function section(titre, cartes) {
  /** @type {HTMLElement[]} */
  const morceaux = [el("h2", "stats__section", titre)];
  /** @type {HTMLElement | undefined} */
  let groupe;
  for (const c of cartes) {
    if (c.classList.contains("stats__carte--large")) {
      morceaux.push(c);
      groupe = undefined;
      continue;
    }
    if (groupe === undefined) {
      groupe = el("div", "stats__groupe");
      morceaux.push(groupe);
    }
    groupe.append(c);
  }
  return morceaux;
}

/**
 * Compose l'ecran.
 * @param {Ecran} ecran
 */
function affiche(ecran) {
  const { stats, filtres: retenus } = ecran;
  if (retenus.type === "salmon") {
    elements.statsContenu.replaceChildren(carteSalmon(ecran));
    return;
  }
  // Un critere de match ecarte les Salmon Run : leur carte serait vide.
  const avecSalmon = retenus.type === undefined && retenus.mode === undefined && retenus.stage === undefined && retenus.arme === undefined;
  const cartes = [carteBilan(ecran)];
  const rotation = carte("Rotation en cours", undefined, "stats__carte--large");
  rotation.append(el("p", "stats__vide", "Lecture de la rotation…"));
  cartes.push(rotation);

  const parMode = carte("Par mode");
  parMode.append(tableDeGroupes(stats.parMode));
  // La plus longue liste : sur toute la largeur, coupee en deux tables cote a cote.
  const parStage = carte("Par stage", undefined, "stats__carte--large");
  const stages = stats.parStage.slice(0, 26);
  const moitie = Math.ceil(stages.length / 2);
  const deuxTables = el("div", "stats__colonnes stats__colonnes--larges");
  deuxTables.append(tableDeGroupes(stages.slice(0, moitie), moitie));
  if (stages.length > moitie) deuxTables.append(tableDeGroupes(stages.slice(moitie), moitie));
  parStage.append(deuxTables);
  const parArme = carte("Par arme");
  parArme.append(tableDeGroupes(stats.parArme));
  const parLobby = carte("Par lobby");
  parLobby.append(tableDeGroupes(stats.parLobby));

  elements.statsContenu.replaceChildren(
    ...section("Vue d'ensemble", cartes),
    ...section("Progression", [carteNote(ecran), carteJours(ecran), carteSeries(ecran), carteRang(ecran), carteObjectifs(ecran)]),
    ...section("Où tu gagnes", [parMode, parLobby, parArme, carteAdversaires(ecran), parStage, carteGrille(ecran)]),
    ...section("Ton jeu", [carteLobby(ecran), carteMedailles(ecran), carteFatigue(ecran), carteRecords(ecran)]),
    ...section("Ton entourage", [carteCoequipiers(ecran), carteSessions(ecran), carteClub()]),
    ...(avecSalmon ? section("Salmon Run", [carteSalmon(ecran)]) : []),
  );

  void api
    .statistiquesRotation()
    .then((creneaux) => rotation.replaceWith(carteRotation(creneaux)))
    .catch((erreur) => {
      rotation.replaceChildren(el("h3", "stats__titre", "Rotation en cours"), el("p", "stats__erreur", `splatoon3.ink injoignable : ${messageDe(erreur)}`));
    });
}

/** Calcule et affiche ; l'etat dit ce qui se passe. */
let calculEnCours = Promise.resolve();
function charge() {
  perime = false;
  calculEnCours = calculEnCours
    .then(() => api.statistiques(filtres))
    .then((ecran) => {
      remplisLesListes(ecran.choix);
      affiche(ecran);
      afficheLEtat(ecran.matchsGardes);
    })
    .catch((erreur) => {
      elements.statsContenu.replaceChildren(el("p", "stats__erreur", messageDe(erreur)));
    });
}

/** Dernier nombre de matchs connu, pour l'etat. */
let matchsConnus = 0;

/** @param {number} [matchs] */
function afficheLEtat(matchs) {
  if (matchs !== undefined) matchsConnus = matchs;
  void api
    .historiqueListe(1)
    .then(({ synchro }) => {
      if (synchro.import !== undefined) {
        elements.statsEtat.textContent = `Récupération : page ${synchro.import.page}, ${fr(synchro.import.matchs)} matchs lus…`;
      } else if (synchro.erreur !== undefined) {
        elements.statsEtat.textContent = synchro.erreur;
      } else {
        elements.statsEtat.textContent =
          `${fr(matchsConnus)} matchs dans la base` +
          (synchro.importFini === undefined ? "" : ` · tout récupéré le ${dateCourte(synchro.importFini.date)}`);
      }
      elements.boutonStatsImporter.disabled = synchro.enCours;
      // Une relecture vient de finir sous nos yeux : on recalcule.
      if (!synchro.enCours && perime && ongletCourant() === "statistiques") charge();
    })
    .catch(() => {});
}

/**
 * Remplit les listes d'apres ce que la base contient, en gardant le choix en
 * cours (meme s'il n'a plus de partie : on ne le retire pas sous les yeux).
 * @param {import("../statistiquesHandler.ts").ChoixDesFiltres} choix
 */
function remplisLesListes(choix) {
  /** @param {HTMLSelectElement} liste @param {{ groupe?: string; valeurs: import("../statistiquesHandler.ts").Proposition[] }[]} groupes */
  const remplis = (liste, groupes) => {
    const garde = liste.value;
    const tous = /** @type {HTMLOptionElement} */ (liste.options[0]);
    liste.replaceChildren(tous);
    for (const { groupe, valeurs } of groupes) {
      const parent = groupe === undefined ? liste : el("optgroup");
      if (parent instanceof HTMLOptGroupElement) {
        parent.label = groupe ?? "";
        liste.append(parent);
      }
      for (const v of valeurs) {
        const option = el("option", "", `${v.nom} (${fr(v.parties)})`);
        option.value = v.cle;
        parent.append(option);
      }
    }
    if (garde !== "" && ![...liste.options].some((o) => o.value === garde)) {
      const option = el("option", "", `${garde} (aucune)`);
      option.value = garde;
      liste.append(option);
    }
    liste.value = garde;
  };
  remplis(elements.statsType, choix.types);
  remplis(elements.statsMode, [{ valeurs: choix.modes }]);
  remplis(elements.statsStage, [{ valeurs: choix.stages }]);
  remplis(elements.statsArme, [{ valeurs: choix.armes }]);
  marqueLesFiltres();
}

/** Les filtres retenus, en clair, sans la periode (le bilan la dit deja). */
function resumeDesFiltres() {
  return LISTES.filter(([, liste]) => liste.value !== "" && !liste.disabled)
    .map(([, liste]) => liste.selectedOptions[0]?.textContent?.replace(/ \([^)]*\)$/, "") ?? "")
    .join(" · ");
}

/** Souligne les filtres qui retiennent quelque chose, et grise ce qui ne s'applique pas. */
function marqueLesFiltres() {
  const salmon = elements.statsType.value === "salmon";
  for (const [nom, liste] of LISTES) {
    // Un Salmon Run n'a ni mode, ni stage de match, ni arme choisie.
    if (nom !== "type") liste.disabled = salmon;
    liste.parentElement?.classList.toggle("stats__filtre--actif", liste.value !== "" && !liste.disabled);
  }
  const actifs = LISTES.filter(([, liste]) => liste.value !== "" && !liste.disabled).length;
  elements.boutonStatsEffacer.hidden = actifs === 0;
  elements.statsFiltresCompte.hidden = actifs === 0;
  elements.statsFiltresCompte.textContent = String(actifs);
  const criteres = resumeDesFiltres();
  elements.statsResume.textContent = [libelleDeLaPeriode(), ...(criteres === "" ? [] : [criteres])].join(" · ");
}

/** La periode en clair, pour le resume a cote du bouton. */
function libelleDeLaPeriode() {
  const { periode } = filtres;
  if (typeof periode === "string") {
    return [...elements.statsPeriode.options].find((o) => o.value === periode)?.textContent ?? periode;
  }
  const date = (/** @type {number} */ ms) =>
    new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return `du ${date(periode.du)} au ${date(periode.au - 60_000)}`;
}

/** @param {boolean} ouvert */
function ouvreLesFiltres(ouvert) {
  elements.statsFiltres.hidden = !ouvert;
  elements.boutonStatsFiltres.setAttribute("aria-expanded", String(ouvert));
}

elements.boutonStatsFiltres.addEventListener("click", () => ouvreLesFiltres(elements.statsFiltres.hidden));
elements.statsFiltres.addEventListener("keydown", (evenement) => {
  if (evenement.key !== "Escape") return;
  ouvreLesFiltres(false);
  elements.boutonStatsFiltres.focus();
});

/** Relit les listes de criteres dans `filtres`. */
function lisLesListes() {
  const salmon = elements.statsType.value === "salmon";
  /** @type {Filtres} */
  const lus = { periode: filtres.periode };
  for (const [nom, liste] of LISTES) {
    if (liste.value === "" || (salmon && nom !== "type")) continue;
    // La valeur vient de nos propres options ; le processus principal la verifie.
    /** @type {Record<string, string>} */ (/** @type {unknown} */ (lus))[nom] = liste.value;
  }
  filtres = lus;
}

for (const [, liste] of LISTES) {
  liste.addEventListener("change", () => {
    lisLesListes();
    marqueLesFiltres();
    charge();
  });
}

elements.boutonStatsEffacer.addEventListener("click", () => {
  for (const [, liste] of LISTES) liste.value = "";
  lisLesListes();
  marqueLesFiltres();
  charge();
});

elements.statsPeriode.addEventListener("change", () => {
  const choisie = elements.statsPeriode.value;
  elements.statsDates.hidden = choisie !== "dates";
  if (choisie === "dates") {
    elements.statsDu.focus();
    surLesDates();
    return;
  }
  filtres = { ...filtres, periode: /** @type {Filtres["periode"]} */ (choisie) };
  marqueLesFiltres();
  charge();
});

/**
 * Entre deux dates : il faut le debut ; sans fin, jusqu'a maintenant.
 * @param {string} debut @param {string} fin
 */
function bornesSaisies(debut, fin) {
  const du = Date.parse(debut);
  if (Number.isNaN(du)) return undefined;
  const auSaisi = Date.parse(fin);
  // La minute de fin est comprise.
  return { du, au: Number.isNaN(auSaisi) ? Date.now() + 60_000 : auSaisi + 60_000 };
}

function surLesDates() {
  const bornes = bornesSaisies(elements.statsDu.value, elements.statsAu.value);
  if (bornes === undefined) return;
  if (bornes.au <= bornes.du) {
    elements.statsEtat.textContent = "La fin doit venir après le début.";
    return;
  }
  filtres = { ...filtres, periode: bornes };
  marqueLesFiltres();
  charge();
}
elements.statsDu.addEventListener("change", surLesDates);
elements.statsAu.addEventListener("change", surLesDates);

elements.boutonStatsImporter.addEventListener("click", () => {
  elements.boutonStatsImporter.disabled = true;
  void api
    .historiqueImporteTout()
    .then(charge)
    .catch((erreur) => {
      elements.statsEtat.textContent = messageDe(erreur);
    });
});

elements.boutonStatsCsv.addEventListener("click", () => {
  cacheLesBandeaux();
  void api
    .historiqueExporteCsv()
    .then((chemin) => {
      if (chemin !== undefined) bandeau(elements.succes, `Historique exporté : ${chemin}`);
    })
    .catch((erreur) => bandeau(elements.erreur, messageDe(erreur)));
});

// L'historique change : l'etat suit tout de suite, le calcul a la prochaine
// ouverture (ou maintenant si l'onglet est ouvert et qu'aucune recuperation ne tourne).
api.onHistoriqueProgress(() => {
  perime = true;
  if (ongletCourant() === "statistiques") afficheLEtat();
});

aLOuvertureDe("statistiques", () => {
  if (perime) charge();
  else afficheLEtat();
});
