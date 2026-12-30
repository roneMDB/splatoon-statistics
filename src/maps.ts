/**
 * Les maps du jeu pour l'onglet « Maps » : noms francais et anglais, vue en
 * grand, et plan vu de dessus dans chaque mode.
 *
 * Les images viennent de `npm run pictos`, comme les autres pictos. Une image
 * absente n'est pas une erreur : la map garde ses noms.
 */

import { DEFAULT_PICTOS_DIR } from "./config.ts";
import { libelleDuMode, stagesConnus } from "./libelles.fr.ts";
import { lisUnPicto } from "./report/pictos.ts";

export type MapDuJeu = {
  cle: string;
  francais: string;
  anglais: string;
  /** Petite vue, en URI `data:`. */
  vignette?: string;
};

export type ImagesDeLaMap = {
  /** Vue en grand, en URI `data:`. */
  paysage?: string;
  /** Un plan par mode, dans l'ordre d'affichage ; les plans absents sont omis. */
  plans: { regle: string; libelle: string; image: string }[];
};

/** Les modes classes d'abord, la Guerre de Territoire ensuite. */
const MODES_DES_PLANS = ["area", "yagura", "hoko", "asari", "nawabari"] as const;

/** Toutes les maps, vignette comprise. */
export function chargeLesMaps(dossier: string = DEFAULT_PICTOS_DIR): Promise<MapDuJeu[]> {
  return Promise.all(
    stagesConnus().map(async (stage) => {
      const vignette = await lisUnPicto(dossier, "stages", stage.cle);
      return { ...stage, ...(vignette !== undefined ? { vignette } : {}) };
    }),
  );
}

/** Les grandes images d'une map, lues a la demande : elles pesent trop pour partir avec la liste. */
export async function chargeLesImagesDeLaMap(
  cle: string,
  dossier: string = DEFAULT_PICTOS_DIR,
): Promise<ImagesDeLaMap> {
  if (!stagesConnus().some((stage) => stage.cle === cle)) throw new Error("Cette map est inconnue.");
  const paysage = await lisUnPicto(dossier, "paysages", cle);
  const plans: ImagesDeLaMap["plans"] = [];
  for (const regle of MODES_DES_PLANS) {
    const image = await lisUnPicto(dossier, "plans", `${cle}_${regle}`);
    if (image !== undefined) plans.push({ regle, libelle: libelleDuMode(regle), image });
  }
  return { ...(paysage !== undefined ? { paysage } : {}), plans };
}
