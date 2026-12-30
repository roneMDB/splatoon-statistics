/**
 * Tirage au sort d'une serie de manches, et sa mise en texte. Moitie pure de
 * `preparation.js` : ni DOM, ni pont, pour etre testee seule.
 */

/** @typedef {{ cle: string; regle: string }} Manche */

/**
 * Melange une copie de la liste (Fisher-Yates).
 * @template T
 * @param {readonly T[]} liste
 * @param {() => number} hasard
 * @returns {T[]}
 */
function melange(liste, hasard) {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i -= 1) {
    const j = Math.floor(hasard() * (i + 1));
    [copie[i], copie[j]] = [/** @type {T} */ (copie[j]), /** @type {T} */ (copie[i])];
  }
  return copie;
}

/**
 * Tire `nombre` manches : jamais deux fois la meme map, et des modes qui
 * tournent (chacun passe une fois avant qu'un autre revienne, et jamais deux
 * fois de suite quand il y en a plusieurs).
 * @param {{ maps: readonly string[]; modes: readonly string[]; nombre: number; hasard?: () => number }} options
 * @returns {Manche[]}
 */
export function tireAuSort({ maps, modes, nombre, hasard = Math.random }) {
  if (modes.length === 0) return [];
  /** @type {string[]} */
  const suite = [];
  while (suite.length < nombre) {
    const tour = melange(modes, hasard);
    // Le tour ne commence pas par le mode qui finit le precedent.
    if (tour.length > 1 && tour[0] === suite.at(-1)) tour.push(/** @type {string} */ (tour.shift()));
    suite.push(...tour);
  }
  return melange(maps, hasard)
    .slice(0, nombre)
    .map((cle, rang) => ({ cle, regle: /** @type {string} */ (suite[rang]) }));
}

/**
 * La serie en Markdown de Discord, une manche par ligne.
 * @param {readonly Manche[]} manches
 * @param {(cle: string) => { francais: string; anglais: string } | undefined} nomsDe
 * @param {(regle: string) => string} modeDe
 */
export function enTexte(manches, nomsDe, modeDe) {
  return manches
    .map(({ cle, regle }, rang) => {
      const noms = nomsDe(cle);
      const map = noms === undefined ? cle : noms.anglais === noms.francais ? noms.francais : `${noms.francais} (${noms.anglais})`;
      return `${rang + 1}. **${modeDe(regle)}** — ${map}`;
    })
    .join("\n");
}
