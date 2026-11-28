/**
 * La rotation des stages en cours, lue sur splatoon3.ink (qui relaie
 * SplatNet), et le bilan du joueur sur ce qui est en jeu.
 *
 * splatoon3.ink demande un User-Agent qui nomme le client : on envoie le nom
 * de l'application, sans rien qui identifie le joueur.
 */

import { cleDuStageSplatnet, libelleDuLobby, libelleDuMode, libelleDuStage } from "./libelles.fr.ts";
import type { Groupe, Statistiques } from "./statistiques.ts";

export const ADRESSE_DES_ROTATIONS = "https://splatoon3.ink/data/schedules.json";
const USER_AGENT_ROTATION = "splatoon-statistics (application de bureau)";

/** Regles SplatNet -> cles stat.ink. */
const REGLES: Record<string, string> = {
  TURF_WAR: "nawabari",
  AREA: "area",
  LOFT: "yagura",
  GOAL: "hoko",
  CLAM: "asari",
};

export type StageEnJeu = {
  cle: string;
  nom: string;
  /** Mon bilan dans ce mode sur ce stage. */
  bilan?: Pick<Groupe, "parties" | "victoires" | "defaites">;
};

export type CreneauDeRotation = {
  /** Cle stat.ink du lobby (`bankara_challenge`...). */
  lobby: string;
  lobbyNom: string;
  regle: string;
  regleNom: string;
  /** ISO. */
  debut: string;
  fin: string;
  stages: StageEnJeu[];
  /** Mon bilan dans ce mode, tous stages confondus. */
  bilanDuMode?: Pick<Groupe, "parties" | "victoires" | "defaites">;
};

type Reglage = { vsStages?: { vsStageId?: number; name?: string }[]; vsRule?: { rule?: string; name?: string } };
type Noeud = {
  startTime?: string;
  endTime?: string;
  regularMatchSetting?: Reglage | null;
  bankaraMatchSettings?: (Reglage & { bankaraMode?: string })[] | null;
  xMatchSetting?: Reglage | null;
};
type Horaires = {
  data?: {
    regularSchedules?: { nodes?: Noeud[] };
    bankaraSchedules?: { nodes?: Noeud[] };
    xSchedules?: { nodes?: Noeud[] };
  };
};

function creneau(lobby: string, noeud: Noeud, reglage: Reglage | null | undefined): CreneauDeRotation | undefined {
  if (reglage === null || reglage === undefined || noeud.startTime === undefined || noeud.endTime === undefined) {
    return undefined;
  }
  const regle = REGLES[reglage.vsRule?.rule ?? ""] ?? reglage.vsRule?.rule ?? "";
  return {
    lobby,
    lobbyNom: libelleDuLobby(lobby),
    regle,
    regleNom: libelleDuMode(regle, reglage.vsRule?.name),
    debut: noeud.startTime,
    fin: noeud.endTime,
    stages: (reglage.vsStages ?? []).map((stage) => {
      const cle = cleDuStageSplatnet(String(stage.vsStageId ?? "")) ?? stage.name ?? "";
      return { cle, nom: libelleDuStage(cle, stage.name) };
    }),
  };
}

/**
 * Les creneaux en cours a `maintenant` (ms), et les suivants : series et
 * ouvert, Match X, Match classique.
 */
export function lisLesCreneaux(horaires: Horaires, maintenant: number, combien = 2): CreneauDeRotation[] {
  const donnees = horaires.data ?? {};
  const aVenir = (noeuds: Noeud[] | undefined) =>
    (noeuds ?? []).filter((noeud) => noeud.endTime !== undefined && Date.parse(noeud.endTime) > maintenant).slice(0, combien);
  const creneaux: (CreneauDeRotation | undefined)[] = [];
  for (const noeud of aVenir(donnees.bankaraSchedules?.nodes)) {
    for (const reglage of noeud.bankaraMatchSettings ?? []) {
      creneaux.push(creneau(reglage.bankaraMode === "CHALLENGE" ? "bankara_challenge" : "bankara_open", noeud, reglage));
    }
  }
  for (const noeud of aVenir(donnees.xSchedules?.nodes)) creneaux.push(creneau("xmatch", noeud, noeud.xMatchSetting));
  for (const noeud of aVenir(donnees.regularSchedules?.nodes)) {
    creneaux.push(creneau("regular", noeud, noeud.regularMatchSetting));
  }
  return creneaux.filter((c): c is CreneauDeRotation => c !== undefined);
}

const bilan = (groupe: Groupe | undefined) =>
  groupe === undefined ? undefined : { parties: groupe.parties, victoires: groupe.victoires, defaites: groupe.defaites };

/** Ajoute a chaque creneau mon bilan, tire des statistiques. */
export function avecMonBilan(creneaux: readonly CreneauDeRotation[], stats: Statistiques): CreneauDeRotation[] {
  const cases = new Map(stats.grille.cases.map((groupe) => [groupe.cle, groupe]));
  const modes = new Map(stats.parMode.map((groupe) => [groupe.cle, groupe]));
  return creneaux.map((c) => {
    const duMode = bilan(modes.get(c.regle));
    return {
      ...c,
      ...(duMode !== undefined ? { bilanDuMode: duMode } : {}),
      stages: c.stages.map((stage) => {
        const surCeStage = bilan(cases.get(`${c.regle}|${stage.cle}`));
        return surCeStage === undefined ? stage : { ...stage, bilan: surCeStage };
      }),
    };
  });
}

/** Lit les horaires sur splatoon3.ink. */
export async function litLesHoraires(fetcher: typeof fetch = fetch): Promise<Horaires> {
  const reponse = await fetcher(ADRESSE_DES_ROTATIONS, {
    headers: { "user-agent": USER_AGENT_ROTATION },
    signal: AbortSignal.timeout(20_000),
  });
  if (!reponse.ok) throw new Error(`splatoon3.ink a renvoye le statut ${reponse.status}.`);
  return (await reponse.json()) as Horaires;
}
