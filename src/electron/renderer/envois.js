/**
 * Parties envoyees a stat.ink, dans la colonne de droite au-dessus du
 * formulaire : la derniere serie (bilan, frise, recuperation), puis une ligne
 * par partie, jour par jour, qui se deplie sur les statistiques du match.
 *
 * La liste vient de l'historique (une base SQLite du processus principal,
 * voir `src/historique.ts`) : elle survit au redemarrage, et comprend les
 * matchs envoyes hors de l'application (le cron), relus sur stat.ink. Le
 * processus principal previent a chaque changement ; la fenetre relit alors
 * ses `limite` premieres parties.
 *
 * Les statistiques des joueurs sont lues au premier depliage (canal
 * `readStatinkBattle`, qui les prend dans la base quand il les a deja), puis
 * gardees : replier et redeplier ne refait pas d'appel.
 *
 * La liste n'est pas reconstruite a chaque changement : chaque ligne est mise a
 * jour en place, pour qu'une ligne depliee le reste quand une partie arrive.
 */

import { api, bandeau, cacheLesBandeaux, elements, messageDe } from "./elements.js";
import { montreLaVue } from "./etat.js";
import { montreLOnglet, signaleUneNouvellePartie } from "./onglets.js";
import { rafraichisLaSerie } from "./serie.js";
import { afficheLaManche, texteDeLaDuree, texteDuScore } from "./manche.js";
import { formateLHeure } from "./matchs.js";
import { versChampDate } from "./recuperation.js";

/** @typedef {import("../../veille.ts").EtatDeVeille} EtatDeVeille */
/** @typedef {import("../../historique.ts").PartieDeLHistorique} PartieSuivie */
/** @typedef {import("../historiqueHandler.ts").EtatDeLHistorique} EtatDeLHistorique */
/** @typedef {import("../../battleDetail.ts").BattleDetail} BattleDetail */
/** @typedef {import("../../battleDetail.ts").JoueurDeManche} JoueurDeManche */

/** @type {Record<string, string>} */
const RESULTATS = { Victory: "Victoire", Defeat: "Défaite", Draw: "Égalité", Clear: "Réussite" };

/** @type {Record<PartieSuivie["statut"], string>} */
const STATUTS = { envoi: "envoi…", envoyee: "envoyée ✓", deja: "déjà sur stat.ink", echec: "échec de l'envoi" };

/** Duree pendant laquelle une partie qui vient d'arriver reste mise en evidence. */
const DUREE_NOUVELLE_MS = 8000;

/** Marge autour des parties pour la fenetre de recuperation : leurs heures sont exactes. */
const MARGE_MS = 60 * 1000;

/**
 * Parties montrees d'abord, puis ajoutees par « Voir plus » : le reglage
 * `partiesAffichees`, lu au demarrage. 30 en attendant.
 */
let parPage = 30;

/**
 * Une ligne affichee, et ce qu'elle montre : on ne la retouche que si la
 * partie a change (l'envoi qui aboutit, par exemple).
 * @typedef {{ li: HTMLLIElement; signature: string; url: string | undefined }} LigneDEnvoi
 */

/** Uuid de la partie -> sa ligne. */
/** @type {Map<string, LigneDEnvoi>} */
const lignes = new Map();

/** Adresse stat.ink -> lecture en cours ou faite. Survit a la ligne. */
/** @type {Map<string, Promise<BattleDetail>>} */
const details = new Map();

/**
 * Debut de la plus recente partie deja montree (ms). Une partie plus recente
 * est nouvelle ; une plus ancienne (« Voir plus », premiere relecture de
 * stat.ink) ne l'est pas. `undefined` tant que la liste est vide.
 * @type {number | undefined}
 */
let plusRecenteVue;

/** Parties deja montrees, pour qu'une annonce devenue envoi ne clignote pas deux fois. */
/** @type {Set<string>} */
const idsVus = new Set();

/** Parties de la derniere liste, la plus recente en tete. */
/** @type {readonly PartieSuivie[]} */
let partiesCourantes = [];

/** Nombre de parties demandees a l'historique. */
let limite = parPage;

/**
 * Le filtre choisi au-dessus de la liste.
 * @type {import("../../historique.ts").FiltreDeLHistorique}
 */
let filtre = {};

/** Dernier etat de l'historique : sa serie sert a « Récupérer ces parties ». */
/** @type {EtatDeLHistorique | undefined} */
let historiqueConnu;

/** Signature de la derniere frise, du bilan et du bouton, pour ne les refaire qu'a un changement. */
let resumeAffiche = "";

/**
 * Une partie de match envoyee a une page stat.ink : la seule qui se deplie.
 * Le Salmon Run (`salmon3`) n'a pas de joueurs a comparer, et le canal ne
 * lit que les matchs.
 * @param {PartieSuivie} partie
 */
function estDepliable(partie) {
  return partie.url !== undefined && /^https:\/\/stat\.ink\/@[^/]+\/spl3\/[0-9a-f-]{36}$/i.test(partie.url);
}

/**
 * Lit (une fois) le detail d'une partie sur stat.ink. Un echec n'est pas
 * garde : « Réessayer » relance la lecture.
 * @param {string} url
 */
function litLeDetail(url) {
  let lecture = details.get(url);
  if (lecture === undefined) {
    lecture = api.readStatinkBattle(url);
    details.set(url, lecture);
    lecture.catch(() => details.delete(url));
  }
  return lecture;
}

/** @param {PartieSuivie} partie */
function signatureDe(partie) {
  return JSON.stringify(partie);
}

/** « Défense de Zone · Pont Esturgeon », ou ce qu'on en sait. */
/** @param {PartieSuivie} partie */
function libelleDeLaPartie(partie) {
  if (partie.nature === "job") return "Salmon Run";
  const morceaux = [partie.regle, partie.stage].filter((morceau) => morceau !== undefined);
  return morceaux.length > 0 ? morceaux.join(" · ") : "Match";
}

/**
 * Mes chiffres sur une ligne : « 4/2/3 · 5 spé » (kills, assistances, morts,
 * speciaux), ou les oeufs d'or et les vagues d'un Salmon Run. Vide tant que
 * le match n'a pas ete relu sur stat.ink.
 * @param {PartieSuivie} partie
 */
function texteDesChiffresDe(partie) {
  const c = partie.chiffres;
  if (c === undefined) return { court: "", long: "" };
  if (partie.nature === "job") {
    const morceaux = [];
    if (c.oeufs !== undefined) morceaux.push(`${c.oeufs} œufs`);
    if (c.vagues !== undefined) morceaux.push(`${c.vagues} vague${c.vagues > 1 ? "s" : ""}`);
    return { court: morceaux.join(" · "), long: "Œufs d'or rapportés · vagues réussies" };
  }
  if (c.kill === undefined || c.death === undefined) return { court: "", long: "" };
  const court = `${c.kill}/${c.assist ?? 0}/${c.death}${c.special === undefined ? "" : ` · ${c.special} spé`}`;
  const long =
    `${c.kill} kills, ${c.assist ?? 0} assistances, ${c.death} morts` +
    (c.special === undefined ? "" : `, ${c.special} spéciaux`) +
    (c.inked === undefined ? "" : `, ${c.inked.toLocaleString("fr-FR")} points d'encrage`) +
    (partie.arme === undefined ? "" : ` — ${partie.arme}`);
  return { court, long };
}

/** « 1 678,6 » : un nombre a la francaise. */
/** @param {number} nombre */
const enFrancais = (nombre) => nombre.toLocaleString("fr-FR");

/**
 * L'enjeu d'une manche, morceau par morceau : « Rang S+5 », « +20 pts ».
 * @param {import("../../battleDetail.ts").ContexteDeManche} contexte
 */
function morceauxDuContexte(contexte) {
  const morceaux = [];
  if (contexte.rang !== undefined) morceaux.push(`Rang ${contexte.rang}`);
  if (contexte.pointsDeRang !== undefined) {
    morceaux.push(`${contexte.pointsDeRang > 0 ? "+" : ""}${contexte.pointsDeRang} pts`);
  }
  if (contexte.puissance !== undefined) morceaux.push(`Puissance ${enFrancais(contexte.puissance)}`);
  if (contexte.serie !== undefined) {
    morceaux.push(`Série ${contexte.serie.victoires} V / ${contexte.serie.defaites} D`);
  }
  return morceaux;
}

/**
 * La seconde ligne d'une partie : lobby, arme, duree, encrage et enjeu ; pour
 * un Salmon Run, stage et danger. Vide si l'on n'en sait rien.
 * @param {PartieSuivie} partie
 */
function texteDesInfos(partie) {
  const { chiffres, contexte } = partie;
  /** @type {(string | undefined)[]} */
  const morceaux = [];
  if (partie.nature === "job") {
    morceaux.push(partie.stage);
    if (chiffres?.danger !== undefined) morceaux.push(`Danger ${enFrancais(chiffres.danger)} %`);
  } else {
    morceaux.push(contexte?.evenement ?? partie.lobby, partie.arme);
  }
  if (partie.debut !== undefined && partie.fin !== undefined) {
    const secondes = Math.round((Date.parse(partie.fin) - Date.parse(partie.debut)) / 1000);
    if (secondes > 0) morceaux.push(texteDeLaDuree({ dureeSecondes: secondes }).replace(" · ", ""));
  }
  if (chiffres?.inked !== undefined) morceaux.push(`${enFrancais(chiffres.inked)} p. d'encre`);
  if (contexte !== undefined) morceaux.push(...morceauxDuContexte(contexte));
  return morceaux.filter((morceau) => morceau !== undefined).join(" · ");
}

/** « 1,12 ». */
/** @param {import("../../notePerf.ts").NoteDeManche} note */
const texteDeLaNote = (note) => aDeuxDecimales(note.valeur);

/** Les criteres de la note : cle, nom, et leur nom dans la phrase de resume. */
const CRITERES = /** @type {const} */ ([
  ["kill", "Éliminations", "les éliminations"],
  ["assist", "Assistances", "les assistances"],
  ["death", "Morts", "les morts"],
  ["special", "Spéciaux", "les spéciaux"],
  ["inked", "Encrage", "l'encrage"],
]);

/** En deca, un critere est « comme prevu » : il s'afficherait a 0,00 ou 0,01. */
const EFFET_NOTABLE = 0.015;

/** @param {number} valeur */
const aDeuxDecimales = (valeur) =>
  valeur.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** « +0,12 », « −0,08 ». @param {number} effet */
function texteDeLEffet(effet) {
  const texte = aDeuxDecimales(Math.abs(effet));
  return texte === "0,00" ? texte : `${effet > 0 ? "+" : "−"}${texte}`;
}

/**
 * Ce qui a le plus monte et le plus baisse la note.
 * @param {import("../../notePerf.ts").NoteDeManche} note
 */
function resumeDeLaNote({ parts }) {
  const tries = [...CRITERES].sort(([a], [b]) => parts[b].effet - parts[a].effet);
  const haut = tries[0];
  const bas = tries.at(-1);
  const morceaux = [];
  if (haut !== undefined && parts[haut[0]].effet >= EFFET_NOTABLE) {
    morceaux.push(`ce qui monte le plus la note : ${haut[2]} (${texteDeLEffet(parts[haut[0]].effet)})`);
  }
  if (bas !== undefined && parts[bas[0]].effet <= -EFFET_NOTABLE) {
    morceaux.push(`ce qui la baisse le plus : ${bas[2]} (${texteDeLEffet(parts[bas[0]].effet)})`);
  }
  const phrase = morceaux.length === 0 ? "tout est proche de ce qu'on attend de l'arme" : morceaux.join(" ; ");
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.`;
}

/**
 * Pourquoi cette note : chaque critere de Splatelo, ce qui etait attendu de
 * l'arme, ce qui a ete fait, et l'effet sur la note. Replie d'office ; vide
 * sans note.
 * @param {JoueurDeManche} joueur
 */
function calculDeLaNote(joueur) {
  const { note } = joueur;
  if (note === undefined) return [];
  const bloc = document.createElement("details");
  bloc.className = "note";
  const titre = document.createElement("summary");
  titre.textContent = `Pourquoi ${texteDeLaNote(note)} ?`;
  const resume = document.createElement("p");
  resume.textContent = resumeDeLaNote(note);

  const table = document.createElement("table");
  table.className = "note__table";
  /** @param {"thead" | "tbody" | "tfoot"} partie @param {string[]} textes @param {string[]} [aides] */
  const ajoute = (partie, textes, aides = []) => {
    const section = table.querySelector(partie) ?? table.appendChild(document.createElement(partie));
    const ligne = document.createElement("tr");
    textes.forEach((texte, rang) => {
      const cellule = document.createElement(rang === 0 || partie === "thead" ? "th" : "td");
      if (cellule.tagName === "TH") cellule.scope = partie === "thead" ? "col" : "row";
      cellule.textContent = texte;
      const aide = aides[rang];
      if (aide) cellule.title = aide;
      ligne.append(cellule);
    });
    section.append(ligne);
    return ligne;
  };
  ajoute(
    "thead",
    ["Critère", "Facteur", "Attendu", "Fait", "Rapport", "Poids", "Effet"],
    [
      "",
      "Facteur de l'arme chez Splatelo : 1,30 = 30 % de plus qu'un joueur moyen",
      "Le total des joueurs de la manche, réparti selon les facteurs de leurs armes",
      "",
      "Fait ÷ attendu ; attendu ÷ fait pour les morts. 1 est ajouté des deux côtés (50 pour l'encrage)",
      "Part du critère dans la note, la même pour toutes les armes",
      "Poids × (rapport − 1) : ce que le critère ajoute ou retire à 1",
    ],
  );
  for (const [mesure, nom] of CRITERES) {
    const part = note.parts[mesure];
    const ligne = ajoute(
      "tbody",
      [
        nom,
        aDeuxDecimales(part.facteur),
        part.attendu.toLocaleString("fr-FR", { maximumFractionDigits: mesure === "inked" ? 0 : 1 }),
        enFrancais(joueur[mesure]),
        `${aDeuxDecimales(part.rapport)}${part.plafonne ? " (max)" : ""}`,
        `${Math.round(part.poids * 100)} %`,
        texteDeLEffet(part.effet),
      ],
      part.plafonne ? ["", "", "", "", "Rapport plafonné par Splatelo"] : [],
    );
    if (Math.abs(part.effet) >= EFFET_NOTABLE) {
      ligne.lastElementChild?.classList.add(part.effet > 0 ? "note__plus" : "note__moins");
    }
  }
  ajoute("tfoot", ["Note = 1 + les effets", "", "", "", "", "", texteDeLaNote(note)]);

  const source = document.createElement("p");
  source.className = "note__source";
  source.textContent =
    "Critères de Splatelo, à retrouver dans l'onglet Armes. 1 = la moyenne de l'arme." +
    (note.armeConnue ? "" : " Cette arme n'a pas de facteurs chez eux : elle est comptée comme moyenne.");
  bloc.append(titre, resume, table, source);
  return [bloc];
}

/**
 * Les indicateurs d'un joueur sur la manche, une case chacun.
 * @param {JoueurDeManche} joueur
 * @param {number} taille Nombre de joueurs dans son equipe.
 */
function casesDuBilan({ bilan, note }, taille) {
  const liste = document.createElement("dl");
  liste.className = "envoi__bilan";
  for (const [nom, valeur, titre] of /** @type {[string, string | undefined, string][]} */ ([
    [
      "Note",
      note === undefined ? undefined : `${texteDeLaNote(note)} (${note.place}ᵉ / ${note.sur})`.replace("(1ᵉ", "(1ᵉʳ"),
      "Note de performance selon l'arme (méthode Splatelo) : 1 = la moyenne de l'arme. Place parmi les joueurs de la manche.",
    ],
    ["Ratio", enFrancais(bilan.ratio), "Éliminations par mort"],
    [
      "Participation",
      bilan.participation === undefined ? undefined : `${bilan.participation} %`,
      "Part des éliminations de l'équipe avec une élimination ou une assistance du joueur",
    ],
    [
      "Élim. / min",
      bilan.killsParMinute === undefined ? undefined : enFrancais(bilan.killsParMinute),
      "Éliminations par minute",
    ],
    [
      "Encre / min",
      bilan.encreParMinute === undefined ? undefined : enFrancais(bilan.encreParMinute),
      "Points d'encrage par minute",
    ],
    [
      "Part d'encre",
      bilan.partDEncre === undefined ? undefined : `${bilan.partDEncre} %`,
      "Part de l'encrage de l'équipe",
    ],
    [
      "Place",
      bilan.rangDansLEquipe === undefined ? undefined : `${bilan.rangDansLEquipe} / ${taille}`,
      "Place dans le classement de l'équipe",
    ],
  ])) {
    if (valeur === undefined) continue;
    const boite = document.createElement("div");
    boite.title = titre;
    const terme = document.createElement("dt");
    terme.textContent = nom;
    const donnee = document.createElement("dd");
    donnee.textContent = valeur;
    boite.append(terme, donnee);
    liste.append(boite);
  }
  return liste;
}

/**
 * L'equipement d'un joueur : une ligne par piece, la capacite principale en tete.
 * @param {JoueurDeManche} joueur
 */
function equipementDuJoueur(joueur) {
  const liste = document.createElement("ul");
  liste.className = "envoi__equipement";
  for (const { piece, capacites } of joueur.equipement) {
    const li = document.createElement("li");
    const nom = document.createElement("span");
    nom.textContent = piece;
    const principale = document.createElement("b");
    principale.textContent = capacites[0] ?? "";
    li.append(nom, " ", principale);
    if (capacites.length > 1) li.append(` · ${capacites.slice(1).join(" · ")}`);
    liste.append(li);
  }
  return liste;
}

/**
 * Le total d'un camp, sous ses joueurs.
 * @param {readonly JoueurDeManche[]} joueurs
 */
function ligneDuTotal(joueurs) {
  /** @param {"kill" | "assist" | "death" | "special" | "inked"} champ */
  const somme = (champ) => joueurs.reduce((total, joueur) => total + joueur[champ], 0);
  const ligne = document.createElement("tr");
  ligne.className = "envoi__total";
  const nom = document.createElement("th");
  nom.scope = "row";
  nom.colSpan = 2;
  nom.textContent = "Total";
  ligne.append(nom);
  for (const valeur of [
    `${somme("kill")} (${somme("assist")})`,
    String(somme("death")),
    String(somme("special")),
    enFrancais(somme("inked")),
    enFrancais(Math.round((10 * somme("kill")) / Math.max(1, somme("death"))) / 10),
    "",
    "",
  ]) {
    const cellule = document.createElement("td");
    cellule.className = "envoi__nombre";
    cellule.textContent = valeur;
    ligne.append(cellule);
  }
  return ligne;
}

/**
 * Le tableau des huit joueurs : arme, K (A), morts, speciaux, encre,
 * ratio, participation, note.
 * @param {BattleDetail} detail
 */
function tableauDesJoueurs(detail) {
  const table = document.createElement("table");
  table.className = "envoi__joueurs";

  const entete = document.createElement("thead");
  const ligneDEntete = document.createElement("tr");
  for (const [texte, titre] of /** @type {[string, string][]} */ ([
    ["", ""],
    ["", ""],
    ["K (A)", "Éliminations (assistances)"],
    ["M", "Morts"],
    ["Spé", "Spéciaux"],
    ["Encre", "Points d'encrage"],
    ["Ratio", "Éliminations par mort"],
    ["Part.", "Participation : part des éliminations de l'équipe avec une élimination ou une assistance du joueur"],
    ["Note", "Note de performance selon l'arme (méthode Splatelo) : 1 = la moyenne de l'arme"],
  ])) {
    const cellule = document.createElement("th");
    cellule.scope = "col";
    cellule.textContent = texte;
    if (titre) cellule.title = titre;
    ligneDEntete.append(cellule);
  }
  entete.append(ligneDEntete);
  table.append(entete);

  for (const [titre, joueurs] of /** @type {const} */ ([
    ["Nous", detail.nous],
    ["Eux", detail.eux],
  ])) {
    const corps = document.createElement("tbody");
    const ligneDeCamp = document.createElement("tr");
    ligneDeCamp.className = "envoi__camp";
    const camp = document.createElement("th");
    camp.scope = "rowgroup";
    camp.colSpan = COLONNES;
    camp.textContent = titre;
    ligneDeCamp.append(camp);
    corps.append(ligneDeCamp, ...joueurs.flatMap((joueur) => lignesDuJoueur(joueur, joueurs.length)));
    if (joueurs.length > 0) corps.append(ligneDuTotal(joueurs));
    table.append(corps);
  }
  return table;
}

/** Nombre de colonnes du tableau des joueurs. */
const COLONNES = 9;

/**
 * La ligne d'un joueur, et celle que son nom deplie : ses indicateurs et son
 * equipement. Les miens sont deja autour du tableau : ma ligne ne se deplie pas.
 * @param {JoueurDeManche} joueur
 * @param {number} taille Nombre de joueurs dans son equipe.
 */
function lignesDuJoueur(joueur, taille) {
  const ligne = ligneDeJoueur(joueur);
  const nom = ligne.querySelector("th");
  if (joueur.moi || nom === null) return [ligne];

  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "envoi__joueur";
  bouton.title = "Afficher les indicateurs et l'équipement du joueur";
  bouton.setAttribute("aria-expanded", "false");
  bouton.textContent = joueur.nom;
  nom.replaceChildren(bouton);

  const suite = document.createElement("tr");
  suite.className = "envoi__suite";
  suite.hidden = true;
  const cellule = document.createElement("td");
  cellule.colSpan = COLONNES;
  cellule.append(casesDuBilan(joueur, taille), ...calculDeLaNote(joueur));
  if (joueur.equipement.length > 0) cellule.append(equipementDuJoueur(joueur));
  suite.append(cellule);

  // Le clic vaut sur toute la ligne ; le bouton sert au clavier.
  ligne.classList.add("envoi__depliable");
  ligne.addEventListener("click", () => {
    suite.hidden = !suite.hidden;
    bouton.setAttribute("aria-expanded", String(!suite.hidden));
  });
  return [ligne, suite];
}

/** @param {JoueurDeManche} joueur */
function ligneDeJoueur(joueur) {
  const ligne = document.createElement("tr");
  if (joueur.moi) ligne.className = "envoi__moi";
  if (joueur.deconnecte) ligne.classList.add("envoi__deconnecte");

  const nom = document.createElement("th");
  nom.scope = "row";
  nom.textContent = joueur.moi ? `→ ${joueur.nom}` : joueur.nom;
  if (joueur.deconnecte) nom.title = "Déconnecté";

  const arme = document.createElement("td");
  arme.className = "envoi__arme";
  arme.textContent = joueur.arme;

  ligne.append(nom, arme);
  for (const valeur of [
    `${joueur.kill} (${joueur.assist})`,
    String(joueur.death),
    String(joueur.special),
    joueur.inked.toLocaleString("fr-FR"),
    enFrancais(joueur.bilan.ratio),
    joueur.bilan.participation === undefined ? "—" : `${joueur.bilan.participation} %`,
    joueur.note === undefined ? "—" : texteDeLaNote(joueur.note),
  ]) {
    const cellule = document.createElement("td");
    cellule.className = "envoi__nombre";
    cellule.textContent = valeur;
    ligne.append(cellule);
  }
  return ligne;
}

/**
 * Remplit le bloc deplie d'une ligne : la lecture, son erreur, ou le match.
 * @param {HTMLElement} bloc
 * @param {string} url
 */
function remplisLeDetail(bloc, url) {
  bloc.dataset["url"] = url;
  const attente = document.createElement("p");
  attente.className = "envoi__attente";
  attente.textContent = "Lecture sur stat.ink…";
  bloc.replaceChildren(attente);

  litLeDetail(url)
    .then((detail) => {
      // La ligne a pu changer d'adresse entre-temps.
      if (bloc.dataset["url"] !== url) return;
      const resume = document.createElement("p");
      resume.className = "envoi__resume";
      resume.textContent =
        `${detail.rule} · ${detail.stage} · ${detail.resultLabel ?? "—"}` +
        `${texteDuScore(detail)}${detail.ko ? " KO" : ""}${texteDeLaDuree(detail)}`;

      /** @type {HTMLElement[]} */
      const contenu = [resume];
      const moi = detail.nous.find((joueur) => joueur.moi);
      const enjeu = [detail.lobby, detail.contexte.evenement, ...morceauxDuContexte(detail.contexte)].filter(
        (morceau) => morceau !== undefined,
      );
      if (enjeu.length > 0) {
        const contexte = document.createElement("p");
        contexte.className = "envoi__contexte";
        contexte.textContent = enjeu.join(" · ");
        contenu.push(contexte);
      }
      if (detail.medailles.length > 0) {
        const medailles = document.createElement("p");
        medailles.className = "envoi__medailles";
        medailles.textContent = `🏅 ${detail.medailles.join(" · ")}`;
        contenu.push(medailles);
      }

      if (moi !== undefined) contenu.push(casesDuBilan(moi, detail.nous.length), ...calculDeLaNote(moi));
      const equipement = moi === undefined || moi.equipement.length === 0 ? [] : [equipementDuJoueur(moi)];

      const pied = document.createElement("p");
      pied.className = "envoi__pied";
      const voir = document.createElement("button");
      voir.type = "button";
      voir.className = "bouton--discret";
      voir.textContent = "Voir le détail →";
      voir.addEventListener("click", () => void ouvreLaPartie(url));
      pied.append(voir);

      bloc.replaceChildren(...contenu, tableauDesJoueurs(detail), ...equipement, pied);
    })
    .catch((erreur) => {
      if (bloc.dataset["url"] !== url) return;
      const message = document.createElement("p");
      message.className = "envoi__erreur";
      // Le pont prefixe le message du processus principal : on ne garde que lui.
      message.textContent = messageDe(erreur).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
      const reessayer = document.createElement("button");
      reessayer.type = "button";
      reessayer.className = "bouton--discret";
      reessayer.textContent = "Réessayer";
      reessayer.addEventListener("click", () => remplisLeDetail(bloc, url));
      message.append(" ", reessayer);
      bloc.replaceChildren(message);
    });
}

/**
 * Deplie ou replie une ligne. Le detail n'est lu qu'au premier depliage.
 * @param {HTMLLIElement} li
 */
function basculeLaLigne(li) {
  const bouton = /** @type {HTMLButtonElement | null} */ (li.querySelector(".envoi__deplier"));
  const bloc = /** @type {HTMLElement | null} */ (li.querySelector(".envoi__detail"));
  const url = li.dataset["url"];
  if (bouton === null || bloc === null || url === undefined) return;
  const ouvert = bouton.getAttribute("aria-expanded") !== "true";
  bouton.setAttribute("aria-expanded", String(ouvert));
  li.classList.toggle("envoi--ouvert", ouvert);
  bloc.hidden = !ouvert;
  if (ouvert && bloc.dataset["url"] !== url) remplisLeDetail(bloc, url);
}

/**
 * Habille une ligne d'apres sa partie. Le bloc deplie, s'il existe, reste en
 * place : seul l'en-tete est refait.
 * @param {HTMLLIElement} li
 * @param {PartieSuivie} partie
 */
function habilleLaLigne(li, partie) {
  const depliable = estDepliable(partie);
  const ouvert = depliable && li.classList.contains("envoi--ouvert");
  const nouvelle = li.classList.contains("envoi--nouvelle");
  li.className = `envoi envoi--${partie.statut}`;
  if (nouvelle) li.classList.add("envoi--nouvelle");
  if (partie.resultat === "Victory" || partie.resultat === "Clear") li.classList.add("envoi--victoire");
  if (partie.resultat === "Defeat") li.classList.add("envoi--defaite");
  if (ouvert) li.classList.add("envoi--ouvert");
  if (depliable && partie.url !== undefined) li.dataset["url"] = partie.url;
  else delete li.dataset["url"];

  const entete = document.createElement("div");
  entete.className = "envoi__ligne";

  // Le bouton porte le depliage au clavier et pour les lecteurs d'ecran ; un
  // clic n'importe ou sur la ligne fait de meme (voir l'ecouteur de la liste).
  const deplier = document.createElement(depliable ? "button" : "span");
  deplier.className = "envoi__deplier";
  if (deplier instanceof HTMLButtonElement) {
    deplier.type = "button";
    deplier.setAttribute("aria-expanded", String(ouvert));
    deplier.title = "Afficher les statistiques du match";
  }

  const chevron = document.createElement("span");
  chevron.className = "envoi__chevron";
  chevron.setAttribute("aria-hidden", "true");
  chevron.textContent = depliable ? "▸" : "";

  const heure = document.createElement("span");
  heure.className = "envoi__heure";
  heure.textContent = partie.debut ? formateLHeure(partie.debut) : "—";

  const stage = document.createElement("span");
  stage.className = "envoi__stage";
  stage.textContent = libelleDeLaPartie(partie);

  const resultat = document.createElement("span");
  resultat.className = "envoi__resultat";
  resultat.textContent =
    (partie.resultat ? RESULTATS[partie.resultat] ?? partie.resultat : "") + (partie.ko ? " KO" : "") + texteDuScore(partie);

  const chiffres = document.createElement("span");
  chiffres.className = "envoi__chiffres";
  const texteDesChiffres = texteDesChiffresDe(partie);
  chiffres.textContent = texteDesChiffres.court;
  if (texteDesChiffres.long !== "") chiffres.title = texteDesChiffres.long;

  const statut = document.createElement("span");
  statut.className = "envoi__statut";
  statut.textContent = STATUTS[partie.statut];
  // La reponse de stat.ink a un envoi rate, au survol.
  if (partie.message) statut.title = partie.message;

  deplier.append(chevron, heure, stage, resultat, chiffres, statut);
  const texteInfos = texteDesInfos(partie);
  if (texteInfos !== "") {
    const infos = document.createElement("span");
    infos.className = "envoi__infos";
    infos.textContent = texteInfos;
    infos.title = texteInfos;
    deplier.append(infos);
  }
  entete.append(deplier);

  // Un envoi rate se renvoie : la veille relancee rattrape ce qui manque a stat.ink.
  if (partie.statut === "echec") {
    const renvoyer = document.createElement("button");
    renvoyer.type = "button";
    renvoyer.className = "bouton--discret envoi__renvoyer";
    renvoyer.textContent = "Renvoyer";
    renvoyer.title = "Relancer la veille : son rattrapage renvoie les parties absentes de stat.ink";
    renvoyer.addEventListener("click", () => {
      renvoyer.disabled = true;
      renvoyer.textContent = "Relance…";
      void api
        .veilleRenvoie()
        .then(() => {
          renvoyer.textContent = "Veille relancée";
        })
        .catch((erreur) => {
          renvoyer.disabled = false;
          renvoyer.textContent = "Renvoyer";
          bandeau(elements.erreur, messageDe(erreur));
        });
    });
    entete.append(renvoyer);
  }

  const url = partie.url;
  if (url !== undefined) {
    const lien = document.createElement("button");
    lien.type = "button";
    lien.className = "bouton--discret envoi__lien";
    lien.textContent = "stat.ink";
    lien.title = "Ouvrir la partie sur stat.ink";
    lien.addEventListener("click", () => {
      void api.openExternal(url).catch(() => {});
    });
    entete.append(lien);
  }

  let bloc = /** @type {HTMLElement | null} */ (li.querySelector(".envoi__detail"));
  if (!depliable) {
    bloc?.remove();
    bloc = null;
  } else if (bloc === null) {
    bloc = document.createElement("div");
    bloc.className = "envoi__detail";
    bloc.hidden = true;
  }
  li.replaceChildren(entete, ...(bloc === null ? [] : [bloc]));
  // L'adresse a change sous un bloc deplie (rare) : on relit.
  if (bloc !== null && ouvert && url !== undefined && bloc.dataset["url"] !== url) remplisLeDetail(bloc, url);
}

/**
 * Parties de match envoyees, avec leurs heures, dans l'ordre ou elles ont ete
 * jouees : ce que « Récupérer ces parties » ira chercher.
 * @param {readonly PartieSuivie[]} parties
 */
function partiesARecuperer(parties) {
  return [...parties]
    .reverse()
    .filter(
      (partie) =>
        partie.nature === "battle" &&
        partie.debut !== undefined &&
        (partie.statut === "envoyee" || partie.statut === "deja"),
    );
}

/** @param {readonly PartieSuivie[]} parties */
function bilan(parties) {
  const envoyees = parties.filter((partie) => partie.statut === "envoyee" || partie.statut === "deja");
  const victoires = envoyees.filter((partie) => partie.resultat === "Victory").length;
  const defaites = envoyees.filter((partie) => partie.resultat === "Defeat").length;
  const echecs = parties.filter((partie) => partie.statut === "echec").length;
  const morceaux = [`Dernière série : ${parties.length} partie${parties.length > 1 ? "s" : ""}`];
  if (victoires + defaites > 0) morceaux.push(`${victoires} V / ${defaites} D`);
  if (echecs > 0) morceaux.push(`${echecs} échec${echecs > 1 ? "s" : ""}`);
  const enCours = serieEnCours(envoyees);
  if (enCours !== undefined) morceaux.push(enCours);
  return morceaux.join(" — ");
}

/**
 * La serie de resultats en cours, la plus recente partie en tete : « 3
 * victoires d'affilée ». Rien sous deux parties.
 * @param {readonly PartieSuivie[]} parties
 */
function serieEnCours(parties) {
  const jouees = parties.filter((partie) => partie.resultat === "Victory" || partie.resultat === "Defeat");
  const premier = jouees[0]?.resultat;
  if (premier === undefined) return undefined;
  let nombre = 0;
  while (jouees[nombre]?.resultat === premier) nombre += 1;
  if (nombre < 2) return undefined;
  return premier === "Victory" ? `${nombre} victoires d'affilée` : `${nombre} défaites d'affilée`;
}

/**
 * Frise, bilan, plage horaire et bouton de recuperation, pour la derniere
 * serie (calculee par le processus principal, entiere quelle que soit la
 * longueur de la liste).
 * @param {readonly PartieSuivie[]} serie
 */
function afficheLeResume(serie) {
  elements.envoisBilan.textContent = bilan(serie);

  // La plus recente en tete : de la plus ancienne a la fin de la plus recente.
  const datees = serie.filter((partie) => partie.debut !== undefined);
  const premiere = datees.at(-1)?.debut;
  const derniere = datees[0] === undefined ? undefined : datees[0].fin ?? datees[0].debut;
  elements.envoisPlage.textContent =
    premiere === undefined || derniere === undefined
      ? ""
      : `${jourDe(premiere)}, ${formateLHeure(premiere)} → ${formateLHeure(derniere)}`;

  elements.envoisFrise.replaceChildren(
    ...[...serie].reverse().map((partie) => {
      const pastille = document.createElement("li");
      pastille.className = "envois__pastille";
      if (partie.statut === "echec") pastille.classList.add("envois__pastille--echec");
      else if (partie.resultat === "Victory" || partie.resultat === "Clear") pastille.classList.add("envois__pastille--victoire");
      else if (partie.resultat === "Defeat") pastille.classList.add("envois__pastille--defaite");
      return pastille;
    }),
  );

  const nombre = partiesARecuperer(serie).length;
  elements.boutonEnvoisRecuperer.hidden = nombre === 0;
  elements.boutonEnvoisRecuperer.textContent =
    nombre === 1 ? "Récupérer cette partie →" : `Récupérer ces ${nombre} parties →`;
}

/** Clef de jour locale (AAAA-MM-JJ) d'une date ISO. */
/** @param {string} iso */
function clefDuJour(iso) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/**
 * « aujourd'hui », « hier », ou « mercredi 25 novembre ».
 * @param {string} iso
 */
function jourDe(iso) {
  const maintenant = new Date();
  const hier = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - 1);
  if (clefDuJour(iso) === clefDuJour(maintenant.toISOString())) return "aujourd'hui";
  if (clefDuJour(iso) === clefDuJour(hier.toISOString())) return "hier";
  return new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}

/**
 * L'en-tete d'un jour dans la liste, avec son nombre de parties s'il est connu.
 * @param {string} iso
 * @param {number | undefined} nombre
 */
function enteteDuJour(iso, nombre) {
  const li = document.createElement("li");
  li.className = "envois__jour";
  const jour = jourDe(iso);
  li.textContent =
    `${jour.charAt(0).toUpperCase()}${jour.slice(1)}` +
    (nombre === undefined ? "" : ` · ${nombre} partie${nombre > 1 ? "s" : ""}`);
  return li;
}

/** Ou en est la relecture de stat.ink, en une ligne. */
/** @param {EtatDeLHistorique["synchro"]} synchro */
function texteDeLaSynchro(synchro) {
  if (synchro.enCours) return "Relecture de stat.ink…";
  if (synchro.erreur !== undefined) return `stat.ink injoignable : ${synchro.erreur}`;
  if (synchro.derniere !== undefined) return `stat.ink relu à ${formateLHeure(synchro.derniere)}`;
  return "";
}

/**
 * Le statut de la veille, en tete du bloc.
 * @param {EtatDeVeille} etat
 */
export function afficheLaVeilleDesEnvois(etat) {
  elements.envoisStatut.textContent =
    etat.indisponible === true ? "" : etat.statut === "arretee" ? "veille arrêtée" : "● veille en cours";
  elements.envoisStatut.classList.toggle("envois__statut--actif", etat.statut !== "arretee");
}

/**
 * Met la liste a jour d'apres l'historique.
 * @param {EtatDeLHistorique} etat
 */
function afficheLHistorique(etat) {
  historiqueConnu = etat;

  const { parties, total, serie, synchro } = etat;
  partiesCourantes = parties;
  elements.envoisSynchro.textContent = texteDeLaSynchro(synchro);
  elements.envoisSynchro.classList.toggle("envois__synchro--erreur", synchro.erreur !== undefined);
  elements.boutonEnvoisRelire.disabled = synchro.enCours;
  elements.boutonEnvoisPlus.hidden = parties.length >= total;
  elements.boutonEnvoisPlus.textContent = `Voir plus (${total - parties.length} de plus)`;

  if (parties.length === 0) {
    lignes.clear();
    const filtree = Object.keys(filtre).length > 0;
    const vide = document.createElement("li");
    vide.className = "envois__vide";
    vide.textContent = filtree ? "Aucune partie ne correspond au filtre." : "";
    elements.envoisListe.replaceChildren(...(filtree ? [vide] : []));
    resumeAffiche = "";
    if (filtree && serie.length > 0) {
      afficheLeResume(serie);
      return;
    }
    elements.envoisBilan.textContent = "En attente de la première partie.";
    elements.envoisPlage.textContent = "";
    elements.envoisFrise.replaceChildren();
    elements.boutonEnvoisRecuperer.hidden = true;
    resumeAffiche = "";
    return;
  }

  const resume = JSON.stringify([parties, serie]);
  if (resume === resumeAffiche) return;
  resumeAffiche = resume;
  rafraichisLaSerie();
  afficheLeResume(serie);

  // Nombre de parties par jour, pour les en-tetes.
  /** @type {Map<string, number>} */
  const parJour = new Map();
  for (const partie of parties) {
    if (partie.debut === undefined) continue;
    const clef = clefDuJour(partie.debut);
    parJour.set(clef, (parJour.get(clef) ?? 0) + 1);
  }

  // Le dernier jour charge peut continuer au-dela : son nombre n'est pas sur.
  const tout = parties.length >= total;
  const dernierJour = parties.findLast((partie) => partie.debut !== undefined)?.debut;
  const jourIncomplet = tout || dernierJour === undefined ? undefined : clefDuJour(dernierJour);

  const reference = plusRecenteVue;
  const presentes = new Set();
  /** @type {HTMLLIElement[]} */
  const ordre = [];
  /** @type {string | undefined} */
  let jourCourant;
  for (const partie of parties) {
    if (partie.debut !== undefined) {
      const clef = clefDuJour(partie.debut);
      if (clef !== jourCourant) {
        jourCourant = clef;
        ordre.push(enteteDuJour(partie.debut, clef === jourIncomplet ? undefined : parJour.get(clef)));
      }
    }
    presentes.add(partie.id);
    const signature = signatureDe(partie);
    let ligne = lignes.get(partie.id);
    if (ligne === undefined) {
      ligne = { li: document.createElement("li"), signature: "", url: undefined };
      lignes.set(partie.id, ligne);
    }
    if (ligne.signature !== signature) {
      habilleLaLigne(ligne.li, partie);
      ligne.signature = signature;
      ligne.url = partie.url;
    }
    if (!idsVus.has(partie.id)) {
      idsVus.add(partie.id);
      const debut = partie.debut === undefined ? Infinity : Date.parse(partie.debut);
      if (reference !== undefined && debut > reference) {
        const li = ligne.li;
        li.classList.add("envoi--nouvelle");
        signaleUneNouvellePartie();
        setTimeout(() => li.classList.remove("envoi--nouvelle"), DUREE_NOUVELLE_MS);
      }
    }
    ordre.push(ligne.li);
  }
  const debuts = parties.filter((partie) => partie.debut !== undefined).map((partie) => Date.parse(/** @type {string} */ (partie.debut)));
  if (debuts.length > 0) plusRecenteVue = Math.max(plusRecenteVue ?? -Infinity, ...debuts);
  for (const id of [...lignes.keys()]) if (!presentes.has(id)) lignes.delete(id);
  // Deplacer un noeud existant le garde tel quel : les lignes depliees le restent.
  elements.envoisListe.replaceChildren(...ordre);
}

/** Relit la liste ; une erreur est dite a la place de la relecture de stat.ink. */
let relectureEnCours = Promise.resolve();
function relisLHistorique() {
  // Une relecture a la fois, dans l'ordre : la derniere demandee gagne.
  relectureEnCours = relectureEnCours
    .then(() => api.historiqueListe(limite, filtre))
    .then(afficheLHistorique)
    .catch((erreur) => {
      elements.envoisSynchro.textContent = `Historique illisible : ${messageDe(erreur)}`;
      elements.envoisSynchro.classList.add("envois__synchro--erreur");
    });
}

/**
 * Ouvre une partie envoyee dans la vue manche, avec le passage a la partie
 * voisine (dans l'ordre ou elles ont ete jouees) et le retour au formulaire.
 * @param {string} url
 */
async function ouvreLaPartie(url) {
  const adresses = [...partiesCourantes]
    .reverse()
    .filter(estDepliable)
    .map((partie) => /** @type {string} */ (partie.url));
  const rang = adresses.indexOf(url);
  if (rang === -1) return;

  cacheLesBandeaux();
  try {
    const detail = await litLeDetail(url);
    const precedente = adresses[rang - 1];
    const suivante = adresses[rang + 1];
    afficheLaManche(detail, `Partie ${rang + 1} / ${adresses.length} de la liste`, {
      ...(precedente !== undefined ? { precedente: () => void ouvreLaPartie(precedente) } : {}),
      ...(suivante !== undefined ? { suivante: () => void ouvreLaPartie(suivante) } : {}),
      retour: () => montreLaVue("formulaire"),
    });
  } catch (erreur) {
    bandeau(elements.erreur, messageDe(erreur));
  }
}

// Un clic n'importe ou sur l'en-tete d'une ligne la deplie, sauf sur le lien
// stat.ink, qui garde son propre clic.
elements.envoisListe.addEventListener("click", (evenement) => {
  const cible = /** @type {HTMLElement} */ (evenement.target);
  if (cible.closest(".envoi__lien") !== null) return;
  const entete = cible.closest(".envoi__ligne");
  const li = /** @type {HTMLLIElement | null} */ (entete?.parentElement ?? null);
  if (li === null || li.dataset["url"] === undefined) return;
  basculeLaLigne(li);
});

elements.boutonEnvoisPlus.addEventListener("click", () => {
  limite += parPage;
  relisLHistorique();
});

/** Le filtre lu dans les champs au-dessus de la liste. */
function lisLeFiltre() {
  /** @type {import("../../historique.ts").FiltreDeLHistorique} */
  const lu = {};
  if (elements.envoisFiltreMode.value !== "") lu.regle = elements.envoisFiltreMode.value;
  const resultat = elements.envoisFiltreResultat.value;
  if (resultat === "victoire" || resultat === "defaite") lu.resultat = resultat;
  if (elements.envoisFiltreEchecs.checked) lu.echecs = true;
  if (elements.envoisFiltreJour.value !== "") lu.jour = elements.envoisFiltreJour.value;
  return lu;
}

for (const champ of [
  elements.envoisFiltreMode,
  elements.envoisFiltreResultat,
  elements.envoisFiltreEchecs,
  elements.envoisFiltreJour,
]) {
  champ.addEventListener("change", () => {
    filtre = lisLeFiltre();
    limite = parPage;
    elements.boutonEnvoisFiltreEfface.hidden = Object.keys(filtre).length === 0;
    relisLHistorique();
  });
}

elements.boutonEnvoisFiltreEfface.addEventListener("click", () => {
  elements.envoisFiltreMode.value = "";
  elements.envoisFiltreResultat.value = "";
  elements.envoisFiltreEchecs.checked = false;
  elements.envoisFiltreJour.value = "";
  filtre = {};
  limite = parPage;
  elements.boutonEnvoisFiltreEfface.hidden = true;
  relisLHistorique();
});

// La serie vient de finir : on la montre, avec l'invitation au compte rendu.
api.onSerieTerminee(() => {
  montreLOnglet("envois");
  elements.envoisFinDeSerie.hidden = false;
  rafraichisLaSerie(true);
});

elements.boutonEnvoisRelire.addEventListener("click", () => {
  elements.boutonEnvoisRelire.disabled = true;
  void api.historiqueSynchronise(true).catch(() => {});
});

api.onHistoriqueProgress(relisLHistorique);
// Le reglage d'abord, pour ne pas montrer 30 parties avant d'en montrer 10.
void api
  .readSettings()
  .then(({ actifs }) => {
    parPage = actifs.partiesAffichees;
    limite = parPage;
  })
  .catch(() => {})
  .finally(relisLHistorique);
// Au retour sur la fenetre : le cron a pu envoyer des matchs entre-temps. Le
// processus principal espace ces relectures (5 minutes au moins).
window.addEventListener("focus", () => {
  void api.historiqueSynchronise().catch(() => {});
  // Une serie se finit aussi sans rien de nouveau : 30 minutes ont pu passer.
  rafraichisLaSerie();
});

/**
 * Remplit le formulaire avec la fenetre de la derniere serie : du debut de sa
 * premiere partie a la fin de sa derniere, a une minute pres.
 */
elements.boutonEnvoisRecuperer.addEventListener("click", () => {
  const parties = partiesARecuperer(historiqueConnu?.serie ?? []);
  const debuts = parties.map((partie) => Date.parse(/** @type {string} */ (partie.debut)));
  const fins = parties.map((partie) => Date.parse(partie.fin ?? /** @type {string} */ (partie.debut)));
  if (debuts.length === 0) return;

  cacheLesBandeaux();
  elements.envoisFinDeSerie.hidden = true;
  montreLOnglet("session");
  elements.debut.value = versChampDate(new Date(Math.min(...debuts) - MARGE_MS));
  elements.fin.value = versChampDate(new Date(Math.min(Math.max(...fins) + MARGE_MS, Date.now())));
  elements.formulaire.scrollIntoView({ behavior: "smooth", block: "start" });
  elements.nom.focus({ preventScroll: true });
});
