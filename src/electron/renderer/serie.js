/**
 * En tete de l'onglet « Parties envoyées » : le resume de la derniere serie
 * une fois finie, et l'invitation a faire une pause quand elle tourne mal
 * (voir `src/serie.ts`).
 */

import { api, elements } from "./elements.js";
import { formateLaDate, formateLHeure } from "./matchs.js";
import { el, enNote, fr, kam, pct, tableDeGroupes, tuiles } from "./statistiques.js";

/** @typedef {import("../../serie.ts").ResumeDeSerie} ResumeDeSerie */

/** @param {import("../../serie.ts").PartieMarquante} partie */
const enClair = (partie) =>
  `${enNote(partie.note)} — ${partie.mode}, ${partie.stage}, ${formateLHeure(partie.debut)} (${partie.resultat.toLowerCase()})`;

/** @param {ResumeDeSerie} resume */
function construisLeResume(resume) {
  const { global, habitude, note } = resume;
  const avant = habitude?.global;
  /** @param {string | undefined} valeur */
  const dHabitude = (valeur) => (valeur === undefined ? undefined : `d'habitude ${valeur}`);
  /** @type {[string, string, string?][]} */
  const chiffres = [
    [
      "de victoires",
      pct(global.victoires, global.victoires + global.defaites),
      dHabitude(avant && pct(avant.victoires, avant.victoires + avant.defaites)),
    ],
    ...(note === undefined
      ? []
      : /** @type {[string, string, string?][]} */ ([
          ["note de performance", enNote(note), dHabitude(habitude?.note === undefined ? undefined : enNote(habitude.note))],
        ])),
    ["K/A/M par partie", kam(global.moyennes), dHabitude(avant && kam(avant.moyennes))],
    ["spéciaux par partie", fr(global.moyennes.special), dHabitude(avant && fr(avant.moyennes.special))],
  ];
  /** @type {HTMLElement[]} */
  const morceaux = [tuiles(chiffres)];
  if (resume.meilleure !== undefined) morceaux.push(el("p", "serie__partie", `Meilleure note : ${enClair(resume.meilleure)}`));
  if (resume.moinsBonne !== undefined) morceaux.push(el("p", "serie__partie", `Note la plus basse : ${enClair(resume.moinsBonne)}`));
  if (resume.parMode.length > 1) morceaux.push(tableDeGroupes(resume.parMode));
  morceaux.push(
    el(
      "p",
      "stats__aide",
      avant === undefined
        ? "Pas encore assez de parties dans les 30 jours d'avant pour comparer."
        : `« D'habitude » : tes ${fr(avant.parties)} parties des 30 jours d'avant.`,
    ),
  );
  return morceaux;
}

/** @param {ResumeDeSerie | undefined} resume */
function affiche(resume) {
  const fatigue = resume?.fatigue;
  elements.serieFatigue.hidden = fatigue === undefined;
  if (fatigue !== undefined) {
    elements.serieFatigue.textContent =
      `Une pause ? Sur tes ${fatigue.parties} dernières parties : ${fatigue.victoires} V / ${fatigue.defaites} D, ` +
      `note ${enNote(fatigue.note)} contre ${enNote(fatigue.noteHabituelle)} d'habitude.`;
  }

  elements.serieResume.hidden = resume === undefined || !resume.terminee;
  if (resume === undefined || !resume.terminee) return;
  const { parties, victoires, defaites } = resume.global;
  elements.serieResumeTitre.textContent =
    `Résumé de la série du ${formateLaDate(resume.debut)} : ${parties} ${parties > 1 ? "parties" : "partie"}, ${victoires} V / ${defaites} D` +
    (resume.note === undefined ? "" : `, note ${enNote(resume.note)}`);
  elements.serieResumeCorps.replaceChildren(...construisLeResume(resume));
}

/** Relit la serie. `ouvre` deplie son resume : elle vient de finir. */
export function rafraichisLaSerie(ouvre = false) {
  void api
    .statistiquesSerie()
    .then((resume) => {
      affiche(resume);
      if (ouvre) elements.serieResume.open = true;
    })
    // Le resume n'est qu'un plus : la liste dit deja si l'historique est illisible.
    .catch(() => affiche(undefined));
}
