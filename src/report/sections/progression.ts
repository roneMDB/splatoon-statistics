/**
 * Progression : cette session face a la precedente du meme type (le scrim
 * d'avant, l'intra d'avant). Sans session precedente, la section se tait.
 *
 * On compare des moyennes par manche, pas des totaux : deux sessions n'ont
 * presque jamais le meme nombre de manches.
 */

import type { AnalyseSession } from "../analyse.ts";
import { jourEtMois, moyenne, pourcent, tableau } from "../format.ts";

/** Ce que la section sait de la session precedente. */
export type SessionPrecedente = { analyse: AnalyseSession; debut: string };

/** Ecart sous lequel une moyenne est dite stable : 0,5 kill par manche ne dit rien. */
const ECART_NOTABLE = 0.5;

function parManche(total: number | undefined, manches: number | undefined): number | undefined {
  return total === undefined || manches === undefined || manches === 0 ? undefined : total / manches;
}

/** Le sens de la valeur, pas son merite : moins de morts descend aussi. */
function fleche(avant: number | undefined, apres: number | undefined): string {
  if (avant === undefined || apres === undefined) return "";
  const ecart = apres - avant;
  if (Math.abs(ecart) < ECART_NOTABLE) return "=";
  return ecart > 0 ? "↗" : "↘";
}

export function sectionProgression(analyse: AnalyseSession, precedente?: SessionPrecedente): string[] {
  if (precedente === undefined || analyse.bilan.total === 0 || precedente.analyse.bilan.total === 0) return [];
  const avant = precedente.analyse;
  const lignes: string[] = [`### 📈 Progression depuis le ${jourEtMois(precedente.debut)}`, ""];

  const victoires = (a: AnalyseSession) => pourcent(a.bilan.victoires, a.bilan.victoires + a.bilan.defaites);
  const chiffre = (a: AnalyseSession, cle: "kill" | "death" | "special") => parManche(a.moi?.[cle], a.moi?.manches);
  const affiche = (valeur: number | undefined) => (valeur === undefined ? "—" : moyenne(valeur, 1));

  const rangees: [string, string, string, string][] = [
    ["Victoires", victoires(avant), victoires(analyse), ""],
    ...(["kill", "death", "special"] as const).map((cle): [string, string, string, string] => [
      { kill: "Kills", death: "Morts", special: "Spéciaux" }[cle],
      affiche(chiffre(avant, cle)),
      affiche(chiffre(analyse, cle)),
      fleche(chiffre(avant, cle), chiffre(analyse, cle)),
    ]),
  ];
  lignes.push(...tableau(["Par manche", "Avant", "Cette fois", ""], rangees), "");

  // Le fait le plus parlant : les morts, premier levier d'un joueur de soutien.
  const mortsAvant = chiffre(avant, "death");
  const mortsApres = chiffre(analyse, "death");
  if (mortsAvant !== undefined && mortsApres !== undefined && mortsAvant - mortsApres >= ECART_NOTABLE) {
    lignes.push(`**Moins de morts : ${moyenne(mortsApres, 1)} par manche, contre ${moyenne(mortsAvant, 1)}.**`, "");
  } else if (mortsAvant !== undefined && mortsApres !== undefined && mortsApres - mortsAvant >= ECART_NOTABLE) {
    lignes.push(`**Plus de morts : ${moyenne(mortsApres, 1)} par manche, contre ${moyenne(mortsAvant, 1)}.**`, "");
  }
  return lignes;
}
