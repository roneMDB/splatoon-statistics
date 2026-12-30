/**
 * Mon bilan sur chaque map, pour l'onglet « Maps » : taux de victoire, note,
 * meilleure arme et points a travailler, map par map et mode par mode.
 *
 * Module pur : les matchs et les facteurs d'arme sont passes en argument.
 */

import { maNote } from "./battleDetail.ts";
import type { FacteursDesArmes } from "./notePerf.ts";
import { libelleDuResultat } from "./libelles.fr.ts";
import { CRITERES, regroupe, type Groupe } from "./statistiques.ts";
import type { StatinkBattle } from "./statink/types.ts";

/** Parties au-dessous desquelles on ne conclut rien. */
export const PARTIES_POUR_CONCLURE = 5;

/** Parties recentes montrees dans la fiche d'une map. */
const DERNIERES_PARTIES = 5;

/** Taux de victoire a partir duquel un mode n'est plus « faible ». */
const TAUX_FAIBLE = 0.45;

/** Ecart relatif a mes moyennes du mode a partir duquel un chiffre est signale. */
const ECART_NOTABLE = 0.15;

/** Les parties comptees : toutes, les matchs prives, ou celles en ligne. */
export const LIEUX = ["tout", "prive", "ligne"] as const;
export type Lieu = (typeof LIEUX)[number];

export const estUnLieu = (valeur: unknown): valeur is Lieu => (LIEUX as readonly unknown[]).includes(valeur);

export type Bilan = Groupe & {
  /** Ma note de performance moyenne ; absente sans facteurs d'arme. */
  note?: number;
  /** L'arme au meilleur taux de victoire, parmi celles assez jouees ; absente si elle fait moins bien que ce bilan. */
  meilleureArme?: Groupe;
};

export type BilanDeMode = Bilan & {
  /** Phrases pretes a afficher ; vide si rien ne ressort. */
  aTravailler: string[];
};

export type PartieSurLaMap = {
  /** ISO. */
  debut?: string;
  mode: string;
  resultat: string;
  arme?: string;
  /** « 8/3/5 » : eliminations, assistances, morts. */
  kam?: string;
  url: string;
};

export type BilanDeMap = Bilan & {
  parMode: BilanDeMode[];
  /** Les plus recentes d'abord. */
  dernieres: PartieSurLaMap[];
};

/** Le taux de victoire, nuls exclus ; `undefined` sans partie decidee. */
export const tauxDe = ({ victoires, defaites }: Pick<Groupe, "victoires" | "defaites">): number | undefined =>
  victoires + defaites === 0 ? undefined : victoires / (victoires + defaites);

const enPourcent = (taux: number) => `${Math.round(taux * 100)} %`;
const enFrancais = (nombre: number) => nombre.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

function meilleureArme(matchs: readonly StatinkBattle[], ensemble: Groupe): Groupe | undefined {
  const meilleure = regroupe(matchs, CRITERES.arme)
    .filter((arme) => arme.victoires + arme.defaites >= PARTIES_POUR_CONCLURE)
    .sort((a, b) => (tauxDe(b) ?? 0) - (tauxDe(a) ?? 0) || b.parties - a.parties)[0];
  // Seule arme assez jouee, elle peut perdre plus que les autres reunies : ce n'est pas la meilleure.
  return meilleure !== undefined && (tauxDe(meilleure) ?? 0) >= (tauxDe(ensemble) ?? 0) ? meilleure : undefined;
}

/** Ce qui ressort de ce mode sur cette map, compare a mes parties du meme mode partout. */
export function pointsATravailler(ici: Groupe, partout: Groupe): string[] {
  if (ici.parties < PARTIES_POUR_CONCLURE) {
    return [`Seulement ${ici.parties} partie${ici.parties > 1 ? "s" : ""} : à jouer pour prendre des repères.`];
  }
  const points: string[] = [];
  const taux = tauxDe(ici);
  const tauxPartout = tauxDe(partout);
  if (taux !== undefined && tauxPartout !== undefined && taux < TAUX_FAIBLE) {
    points.push(`Peu de victoires : ${enPourcent(taux)}, contre ${enPourcent(tauxPartout)} dans ce mode toutes maps confondues.`);
  }
  const { moyennes } = ici;
  const reference = partout.moyennes;
  if (moyennes.death > reference.death * (1 + ECART_NOTABLE)) {
    points.push(`Plus de morts qu'ailleurs : ${enFrancais(moyennes.death)} par partie, contre ${enFrancais(reference.death)}.`);
  }
  if (moyennes.special < reference.special * (1 - ECART_NOTABLE)) {
    points.push(`Moins de spéciaux qu'ailleurs : ${enFrancais(moyennes.special)} par partie, contre ${enFrancais(reference.special)}.`);
  }
  if (moyennes.kill + moyennes.assist < (reference.kill + reference.assist) * (1 - ECART_NOTABLE)) {
    points.push(
      `Moins d'éliminations et d'assistances qu'ailleurs : ${enFrancais(moyennes.kill + moyennes.assist)} par partie, ` +
        `contre ${enFrancais(reference.kill + reference.assist)}.`,
    );
  }
  return points;
}

function laPartie(match: StatinkBattle): PartieSurLaMap {
  const arme = CRITERES.arme(match)?.nom;
  const { kill, assist, death } = match as { kill?: unknown; assist?: unknown; death?: unknown };
  const debut = match.start_at?.time;
  return {
    mode: CRITERES.mode(match)?.nom ?? "—",
    resultat: libelleDuResultat(match.result ?? undefined),
    url: match.url,
    ...(debut !== undefined ? { debut: new Date(debut * 1000).toISOString() } : {}),
    ...(arme !== undefined ? { arme } : {}),
    ...(typeof kill === "number" && typeof death === "number"
      ? { kam: `${kill}/${typeof assist === "number" ? assist : 0}/${death}` }
      : {}),
  };
}

/** Mon bilan sur chaque map jouee, par cle stat.ink. */
export function bilanDesMaps(
  tous: readonly StatinkBattle[],
  lieu: Lieu = "tout",
  facteurs?: FacteursDesArmes,
): Record<string, BilanDeMap> {
  const matchs = lieu === "tout" ? tous : tous.filter((match) => (match.lobby?.key === "private") === (lieu === "prive"));
  const partout = new Map(regroupe(matchs, CRITERES.mode).map((mode) => [mode.cle, mode]));

  const avecNote = (groupe: Groupe, siens: readonly StatinkBattle[]): Bilan => {
    const notes =
      facteurs === undefined
        ? []
        : siens.map((match) => maNote(match, facteurs)).filter((note): note is number => note !== undefined);
    const arme = meilleureArme(siens, groupe);
    return {
      ...groupe,
      ...(notes.length > 0 ? { note: notes.reduce((somme, note) => somme + note, 0) / notes.length } : {}),
      ...(arme !== undefined ? { meilleureArme: arme } : {}),
    };
  };

  const maps = regroupe(matchs, CRITERES.stage).map((map) => {
    const siens = matchs.filter((match) => match.stage?.key === map.cle);
    const parMode = regroupe(siens, CRITERES.mode).map((mode) => ({
      ...avecNote(mode, siens.filter((match) => match.rule?.key === mode.cle)),
      aTravailler: pointsATravailler(mode, partout.get(mode.cle) ?? mode),
    }));
    const dernieres = [...siens]
      .sort((a, b) => (b.start_at?.time ?? 0) - (a.start_at?.time ?? 0))
      .slice(0, DERNIERES_PARTIES)
      .map(laPartie);
    return [map.cle, { ...avecNote(map, siens), parMode, dernieres }] as const;
  });
  return Object.fromEntries(maps);
}
