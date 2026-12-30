/**
 * Note de performance d'un joueur sur une manche, selon la methode publiee par
 * Splatelo (https://splatelo.esportbros.tv/js/note-perf.mjs), reecrite ici.
 *
 * Chaque joueur est compare a ce qu'on attend de son arme : le total des
 * joueurs de la manche est reparti selon les facteurs de leurs armes. 1 est la
 * moyenne de l'arme. Les poids sont les memes pour toutes les armes ; seul
 * l'attendu change.
 *
 * Les facteurs viennent du site (voir `electron/facteursHandler.ts`) et ne
 * sont pas dans le depot, qui est public. Ils sont ranges par nom francais.
 */

import { armesEnAnglais } from "./armes.en.ts";
import { nomDeLArme } from "./libelles.fr.ts";

export type Mesure = "kill" | "assist" | "death" | "special" | "inked";
export type Mesures = Record<Mesure, number>;

/** Facteurs par nom d'arme normalise (voir `lisLesFacteurs`). */
export type FacteursDesArmes = {
  parArme: Map<string, Mesures>;
  /** Plafond du rapport des morts : le site le fixe selon la saison. */
  plafondMorts: number;
  /** Les memes facteurs, sous le nom que le site donne a l'arme. */
  armes: { nom: string; facteurs: Mesures }[];
  /** Nombre de manches dont le site les tire, et date de son calcul. */
  manches?: number;
  calculeLe?: string;
};

export type CritereDArme = {
  nom: string;
  /** Cle stat.ink et nom anglais ; absents pour une arme que les tables ne connaissent pas encore. */
  cle?: string;
  anglais?: string;
  /** Nombre de mes parties avec cette arme. */
  jouees: number;
  facteurs: Mesures;
};

/** Ce que montre l'onglet « Armes ». */
export type CriteresDesArmes = {
  poids: Mesures;
  armes: CritereDArme[];
  /** Date de la derniere lecture du site, en ISO. */
  lusLe?: string;
  manches?: number;
  calculeLe?: string;
};

/** Comment une mesure entre dans la note. */
export type PartDeNote = {
  attendu: number;
  /** Facteur de l'arme : 1,3 veut dire 30 % de plus qu'un joueur moyen. */
  facteur: number;
  /** Fait sur attendu (l'inverse pour les morts), amorti et plafonne : 1 = comme prevu. */
  rapport: number;
  /** Vrai si le plafond a retenu le rapport. */
  plafonne: boolean;
  poids: number;
  /** Ce que la mesure ajoute a 1, ou lui retire : `poids x (rapport - 1)`. */
  effet: number;
};

export type NoteDeManche = {
  /** 1 = la moyenne de son arme. */
  valeur: number;
  /** Place parmi tous les joueurs notes de la manche, 1 en tete. */
  place: number;
  sur: number;
  /** Le calcul, mesure par mesure : `valeur` vaut 1 plus la somme des effets. */
  parts: Record<Mesure, PartDeNote>;
  /** Faux si l'arme n'a pas de facteurs : elle est alors comptee comme moyenne. */
  armeConnue: boolean;
};

const POIDS: Mesures = { kill: 0.3, assist: 0.2, death: 0.25, special: 0.15, inked: 0.1 };
const MESURES = Object.keys(POIDS) as Mesure[];
const PLAFOND = 2.5;

/** Ajoute au reel et a l'attendu, pour qu'un petit nombre n'emballe pas le rapport. */
const AMORTI: Mesures = { kill: 1, assist: 1, death: 1, special: 1, inked: 50 };

/** Lettre de chaque mesure dans la reponse du site. */
const LETTRES: Record<Mesure, string> = { kill: "k", assist: "a", death: "m", special: "s", inked: "e" };

const normalise = (nom: string) => nom.normalize("NFC").toLowerCase().replaceAll("’", "'").replace(/\s+/g, " ").trim();

const estPositif = (valeur: unknown): valeur is number =>
  typeof valeur === "number" && Number.isFinite(valeur) && valeur > 0;

/** Lit la reponse du site ; `undefined` si elle n'a pas la forme attendue. */
export function lisLesFacteurs(brut: unknown): FacteursDesArmes | undefined {
  const { facteurs, regles, manches, calculeLe } = (brut ?? {}) as {
    facteurs?: unknown;
    regles?: { plafondMorts?: unknown } | null;
    manches?: unknown;
    calculeLe?: unknown;
  };
  if (typeof facteurs !== "object" || facteurs === null) return undefined;
  const armes: FacteursDesArmes["armes"] = [];
  for (const [arme, valeurs] of Object.entries(facteurs as Record<string, Record<string, unknown> | null>)) {
    const lues = MESURES.map((mesure) => {
      const valeur = valeurs?.[LETTRES[mesure]];
      return [mesure, estPositif(valeur) ? valeur : 1] as const;
    });
    armes.push({ nom: arme, facteurs: Object.fromEntries(lues) as Mesures });
  }
  if (armes.length === 0) return undefined;
  const plafond = regles?.plafondMorts;
  return {
    parArme: new Map(armes.map(({ nom, facteurs: lus }) => [normalise(nom), lus])),
    plafondMorts: estPositif(plafond) ? Math.min(PLAFOND, plafond) : PLAFOND,
    armes,
    ...(estPositif(manches) ? { manches } : {}),
    ...(typeof calculeLe === "string" && Number.isFinite(Date.parse(calculeLe)) ? { calculeLe } : {}),
  };
}

/** Cle et nom anglais de chaque arme, par nom francais et par nom anglais : le site melange parfois les deux. */
const IDENTITES = new Map(
  armesEnAnglais().flatMap((arme) => [
    [normalise(arme.anglais), arme] as const,
    [normalise(nomDeLArme(arme.cle, arme.anglais)), arme] as const,
  ]),
);

/** Les criteres de chaque arme, avec mes parties jouees (`mesArmes` : le nom francais de l'arme de chacune). */
export function criteresDesArmes(
  { armes, manches, calculeLe }: FacteursDesArmes,
  mesArmes: readonly string[],
): CriteresDesArmes {
  const jouees = new Map<string, number>();
  for (const arme of mesArmes) jouees.set(normalise(arme), (jouees.get(normalise(arme)) ?? 0) + 1);
  return {
    poids: POIDS,
    armes: armes.map((arme) => ({ ...arme, ...IDENTITES.get(normalise(arme.nom)), jouees: jouees.get(normalise(arme.nom)) ?? 0 })),
    ...(manches !== undefined ? { manches } : {}),
    ...(calculeLe !== undefined ? { calculeLe } : {}),
  };
}

/** Les notes des joueurs d'une manche, les deux equipes ensemble, dans l'ordre recu. */
export function notesDeLaManche(
  joueurs: ReadonlyArray<Mesures & { nomDeLArme: string }>,
  { parArme, plafondMorts }: FacteursDesArmes,
): NoteDeManche[] {
  const facteurs = joueurs.map((joueur) => parArme.get(normalise(joueur.nomDeLArme)));
  const totaux = MESURES.map((mesure) => ({
    mesure,
    total: joueurs.reduce((somme, joueur) => somme + joueur[mesure], 0),
    facteurs: facteurs.reduce((somme, facteur) => somme + (facteur?.[mesure] ?? 1), 0),
  }));

  const notes = joueurs.map((joueur, rang) => {
    let valeur = 0;
    const parts = {} as Record<Mesure, PartDeNote>;
    for (const { mesure, total, facteurs: somme } of totaux) {
      const facteur = facteurs[rang]?.[mesure] ?? 1;
      const attendu = (total * facteur) / somme;
      const reel = joueur[mesure] + AMORTI[mesure];
      const prevu = attendu + AMORTI[mesure];
      // Mourir moins que prevu est un bon point : le rapport s'inverse.
      const [brut, plafond] = mesure === "death" ? [prevu / reel, plafondMorts] : [reel / prevu, PLAFOND];
      const rapport = Math.min(plafond, brut);
      const poids = POIDS[mesure];
      valeur += poids * rapport;
      parts[mesure] = { attendu, facteur, rapport, plafonne: brut > plafond, poids, effet: poids * (rapport - 1) };
    }
    return { valeur, parts, armeConnue: facteurs[rang] !== undefined };
  });
  return notes.map((note) => ({
    ...note,
    place: 1 + notes.filter((autre) => autre.valeur > note.valeur).length,
    sur: notes.length,
  }));
}
