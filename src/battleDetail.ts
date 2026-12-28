/**
 * Detail d'une manche : tout ce que la vue « manche » affiche, et rien de plus.
 *
 * Complement de `battleRows.ts`, qui reduit chaque manche a quatre colonnes pour
 * le tableau. Ici on aplatit **une seule** manche, a la demande : le detail
 * complet des huit joueurs ne traverse le pont IPC que pour celle qu'on regarde,
 * jamais pour les treize d'une session.
 *
 * Comme `battleRows.ts`, c'est ici que le vocabulaire est traduit, avant
 * d'atteindre la fenetre - celle-ci n'importe rien du noyau.
 */

import { libelleDeLaCapacite } from "./abilites.fr.ts";
import {
  libelleDeLArme,
  libelleDeLaMedaille,
  libelleDuLobby,
  libelleDuMode,
  libelleDuResultat,
  libelleDuStage,
  nomDeLArme,
} from "./libelles.fr.ts";
import { notesDeLaManche, type FacteursDesArmes, type NoteDeManche } from "./notePerf.ts";
import type { KeyedName, StatinkBattle, StatinkTeamMember } from "./statink/types.ts";

/** Une piece d'equipement et ses capacites, la principale en tete. */
export type PieceEquipee = {
  /** « Tête », « Haut » ou « Pieds ». */
  piece: string;
  capacites: string[];
};

/** Un joueur tel que la vue « manche » le montre. */
export type JoueurDeManche = {
  nom: string;
  moi: boolean;
  /** Arme en francais, l'anglais entre parentheses. */
  arme: string;
  /** Cle stat.ink de l'arme (`nzap85`) : c'est a elle que s'attachent mes objectifs. */
  armeCle?: string;
  kill: number;
  assist: number;
  death: number;
  special: number;
  /**
   * Cle stat.ink de la speciale du joueur (`ultrashot`...), telle quelle : la
   * planche en tire le picto qui accompagne son nombre de speciaux, comme en
   * jeu. Absente quand stat.ink ne la donne pas.
   */
  speciale?: string;
  inked: number;
  deconnecte: boolean;
  /** Vide quand stat.ink ne donne pas l'equipement. */
  equipement: PieceEquipee[];
  bilan: BilanDeManche;
  /** Absente sans facteurs d'arme, ou sans statistiques du joueur. */
  note?: NoteDeManche;
};

/** Score de fin de manche, meme forme que dans l'analyse de compte rendu. */
export type ScoreDeManche = { nous: number; eux: number; unite: "%" | "pts" };

/** Ce qui entoure une manche : son enjeu, plus que son deroulement. */
export type ContexteDeManche = {
  /** Nom du match challenge (« Brella Good »), en anglais : stat.ink n'a pas de cle. */
  evenement?: string;
  /** Rang anarchie apres la manche, sinon avant : « S+5 ». */
  rang?: string;
  /** Points de rang gagnes ou perdus. */
  pointsDeRang?: number;
  /** Puissance (X, anarchie, challenge ou festival) apres la manche, sinon avant. */
  puissance?: number;
  /** Victoires et defaites de la serie en cours (anarchie serie, match X). */
  serie?: { victoires: number; defaites: number };
};

/** Les indicateurs d'un joueur, calcules sur la manche. Un indicateur sans donnee est omis. */
export type BilanDeManche = {
  /** Eliminations par mort ; une manche sans mort compte comme une. */
  ratio: number;
  /** Part des eliminations de l'equipe ou il a pris part, en %. */
  participation?: number;
  killsParMinute?: number;
  encreParMinute?: number;
  /** Part de l'encrage de l'equipe, en %. */
  partDEncre?: number;
  /** Sa place dans l'equipe, 1 en tete. */
  rangDansLEquipe?: number;
};

/** Une manche, vue en detail. */
export type BattleDetail = {
  uuid: string;
  /** Lien vers la page stat.ink du match. Chaine vide s'il manque. */
  url: string;
  startedAt: string;
  dureeSecondes?: number;
  rule: string;
  /**
   * Cle brute de la regle (`yagura`, `asari`...), a cote de son libelle
   * traduit. La planche colore ses cartes par regle : un nom de classe CSS ne
   * peut pas se fonder sur un libelle francais accentue.
   */
  ruleKey?: string;
  stage: string;
  /** Resultat brut, cle de mise en forme. */
  result?: string;
  /** Resultat en francais, celui qui s'affiche. */
  resultLabel?: string;
  ko: boolean;
  score?: ScoreDeManche;
  medailles: string[];
  /** Nom francais du lobby. */
  lobby?: string;
  contexte: ContexteDeManche;
  /**
   * Couleurs d'encre reelles des deux equipes, en RGBA hexadecimal tel que
   * stat.ink les donne (`a0c937ff`). Non validees ici, comme les pseudos :
   * c'est au rendu de s'en mefier. Voir `couleurSure` dans `report/planche.ts`.
   */
  couleurNous?: string;
  couleurEux?: string;
  nous: JoueurDeManche[];
  eux: JoueurDeManche[];
};

/** Noms francais des trois emplacements d'equipement, dans l'ordre du jeu. */
const PIECES: ReadonlyArray<readonly [string, string]> = [
  ["headgear", "Tête"],
  ["clothing", "Haut"],
  ["shoes", "Pieds"],
];

const nombre = (valeur: unknown): number =>
  typeof valeur === "number" && Number.isFinite(valeur) ? valeur : 0;

/** Forme d'une capacite dans le payload : seule `key` nous interesse. */
type CapaciteBrute = { key?: string; name?: { en_US?: string } } | null | undefined;

const traduisLaCapacite = (capacite: CapaciteBrute): string | undefined =>
  capacite?.key === undefined
    ? undefined
    : libelleDeLaCapacite(capacite.key, capacite.name?.en_US);

/**
 * Aplatit l'equipement d'un joueur.
 *
 * Une piece absente est omise plutot que rendue vide : stat.ink ne renseigne pas
 * toujours l'equipement, et une ligne « Tête — » n'apprend rien.
 */
function equipementDe(membre: StatinkTeamMember): PieceEquipee[] {
  const gears = membre["gears"] as Record<string, unknown> | undefined;
  if (gears == null || typeof gears !== "object") return [];

  const pieces: PieceEquipee[] = [];
  for (const [cle, nom] of PIECES) {
    const piece = gears[cle] as
      | { primary_ability?: CapaciteBrute; secondary_abilities?: CapaciteBrute[] }
      | undefined;
    if (piece == null) continue;

    const capacites = [
      traduisLaCapacite(piece.primary_ability),
      ...(piece.secondary_abilities ?? []).map(traduisLaCapacite),
    ].filter((capacite): capacite is string => capacite !== undefined);

    if (capacites.length > 0) pieces.push({ piece: nom, capacites });
  }
  return pieces;
}

function joueurDe(
  membre: StatinkTeamMember,
  equipe: readonly StatinkTeamMember[],
  dureeSecondes: number | undefined,
): JoueurDeManche {
  const weapon = membre.weapon;
  const nom = nomDeLArme(weapon?.key, weapon?.name?.en_US);

  return {
    nom: membre.name ?? "(sans nom)",
    moi: membre.me === true,
    arme: libelleDeLArme(nom, weapon?.name?.en_US),
    ...(weapon?.key == null ? {} : { armeCle: weapon.key }),
    kill: nombre(membre.kill),
    assist: nombre(membre.assist),
    death: nombre(membre.death),
    special: nombre(membre.special),
    ...(weapon?.special?.key == null ? {} : { speciale: weapon.special.key }),
    inked: nombre(membre.inked),
    deconnecte: membre.disconnected === true,
    equipement: equipementDe(membre),
    bilan: bilanDe(membre, equipe, dureeSecondes),
  };
}

/** Meme lecture que dans l'analyse : voir `src/report/analyse.ts`. */
export function lisLeScore(battle: Record<string, unknown>): ScoreDeManche | undefined {
  const pourcentNous = Number.parseFloat(String(battle["our_team_percent"] ?? ""));
  const pourcentEux = Number.parseFloat(String(battle["their_team_percent"] ?? ""));
  if (Number.isFinite(pourcentNous) && Number.isFinite(pourcentEux)) {
    return { nous: pourcentNous, eux: pourcentEux, unite: "%" };
  }

  const nous = battle["our_team_count"];
  const eux = battle["their_team_count"];
  if (typeof nous === "number" && typeof eux === "number") {
    return { nous, eux, unite: "pts" };
  }

  return undefined;
}

const nombreOuRien = (valeur: unknown): number | undefined =>
  typeof valeur === "number" && Number.isFinite(valeur) ? valeur : undefined;

/** Champs de puissance de stat.ink : un seul est rempli, selon le lobby. */
const PUISSANCES = [
  "x_power_after",
  "x_power_before",
  "bankara_power_after",
  "bankara_power_before",
  "series_weapon_power_after",
  "series_weapon_power_before",
  "event_power",
  "fest_power",
] as const;

/** Champs du match que lisent `lisLeScore` et `lisLeContexte` : l'historique n'extrait qu'eux. */
export const CHAMPS_DU_CONTEXTE: readonly string[] = [
  "our_team_percent",
  "their_team_percent",
  "our_team_count",
  "their_team_count",
  "event",
  "rank_before",
  "rank_before_s_plus",
  "rank_after",
  "rank_after_s_plus",
  "rank_exp_change",
  "challenge_win",
  "challenge_lose",
  ...PUISSANCES,
];

/** Lit l'enjeu d'une manche ; ce que stat.ink ne donne pas est omis. */
export function lisLeContexte(battle: Record<string, unknown>): ContexteDeManche {
  const evenement = (battle["event"] as Partial<KeyedName> | null | undefined)?.name?.en_US;

  const apres = battle["rank_after"] as KeyedName | null | undefined;
  const lettre = apres ?? (battle["rank_before"] as KeyedName | null | undefined);
  const splus = nombreOuRien(battle[apres == null ? "rank_before_s_plus" : "rank_after_s_plus"]);
  const rang = lettre == null ? undefined : `${lettre.name?.en_US ?? lettre.key.toUpperCase()}${splus ?? ""}`;

  const pointsDeRang = nombreOuRien(battle["rank_exp_change"]);
  const puissance = PUISSANCES.map((champ) => nombreOuRien(battle[champ])).find((valeur) => valeur !== undefined);
  const victoires = nombreOuRien(battle["challenge_win"]);
  const defaites = nombreOuRien(battle["challenge_lose"]);

  return {
    ...(evenement !== undefined ? { evenement } : {}),
    ...(rang !== undefined ? { rang } : {}),
    ...(pointsDeRang !== undefined ? { pointsDeRang } : {}),
    ...(puissance !== undefined ? { puissance } : {}),
    ...(victoires !== undefined && defaites !== undefined ? { serie: { victoires, defaites } } : {}),
  };
}

const auDixieme = (valeur: number) => Math.round(valeur * 10) / 10;

function bilanDe(
  joueur: StatinkTeamMember,
  equipe: readonly StatinkTeamMember[],
  dureeSecondes: number | undefined,
): BilanDeManche {
  const kill = nombre(joueur.kill);
  const inked = nombre(joueur.inked);
  const killsDeLEquipe = equipe.reduce((somme, membre) => somme + nombre(membre.kill), 0);
  const encreDeLEquipe = equipe.reduce((somme, membre) => somme + nombre(membre.inked), 0);
  const minutes = dureeSecondes === undefined ? undefined : dureeSecondes / 60;
  const rang = nombreOuRien(joueur.rank_in_team);

  return {
    ratio: auDixieme(kill / Math.max(1, nombre(joueur.death))),
    ...(killsDeLEquipe > 0
      ? { participation: Math.min(100, Math.round((100 * (kill + nombre(joueur.assist))) / killsDeLEquipe)) }
      : {}),
    ...(minutes !== undefined
      ? { killsParMinute: auDixieme(kill / minutes), encreParMinute: Math.round(inked / minutes) }
      : {}),
    ...(encreDeLEquipe > 0 ? { partDEncre: Math.round((100 * inked) / encreDeLEquipe) } : {}),
    ...(rang !== undefined ? { rangDansLEquipe: rang } : {}),
  };
}

/** Les notes des joueurs, par joueur ; ceux sans statistiques ne comptent pas. */
function notesDe(battle: StatinkBattle, facteurs: FacteursDesArmes): Map<StatinkTeamMember, NoteDeManche> {
  const membres = [...(battle.our_team_members ?? []), ...(battle.their_team_members ?? [])].filter(
    (membre) => membre.kill !== null && membre.death !== null,
  );
  const notes = notesDeLaManche(
    membres.map((membre) => ({
      nomDeLArme: nomDeLArme(membre.weapon?.key, membre.weapon?.name?.en_US),
      kill: nombre(membre.kill),
      assist: nombre(membre.assist),
      death: nombre(membre.death),
      special: nombre(membre.special),
      inked: nombre(membre.inked),
    })),
    facteurs,
  );
  return new Map(membres.map((membre, rang) => [membre, notes[rang] as NoteDeManche]));
}

/** Ma note sur une manche ; `undefined` si mes statistiques n'y sont pas. */
export function maNote(battle: StatinkBattle, facteurs: FacteursDesArmes): number | undefined {
  for (const [membre, note] of notesDe(battle, facteurs)) if (membre.me === true) return note.valeur;
  return undefined;
}

/** Aplatit une manche en vue detaillee, deja traduite. Avec `facteurs`, chaque joueur est note. */
export function toBattleDetail(battle: StatinkBattle, facteurs?: FacteursDesArmes): BattleDetail {
  const debutMs = Date.parse(battle.start_at?.iso8601 ?? "");
  const finMs = Date.parse(battle.end_at?.iso8601 ?? "");
  const dureeSecondes =
    Number.isFinite(debutMs) && Number.isFinite(finMs) && finMs > debutMs
      ? Math.round((finMs - debutMs) / 1000)
      : undefined;

  const medailles = Array.isArray(battle["medals"])
    ? (battle["medals"] as unknown[])
        .filter((medaille): medaille is string => typeof medaille === "string")
        .map(libelleDeLaMedaille)
    : [];

  const notes = facteurs === undefined ? undefined : notesDe(battle, facteurs);
  const equipeDe = (membres: StatinkTeamMember[] | null) =>
    (membres ?? []).map((membre) => {
      const note = notes?.get(membre);
      return { ...joueurDe(membre, membres ?? [], dureeSecondes), ...(note !== undefined ? { note } : {}) };
    });

  return {
    uuid: battle.uuid,
    url: typeof battle.url === "string" ? battle.url : "",
    startedAt: battle.start_at?.iso8601 ?? "",
    ...(dureeSecondes !== undefined ? { dureeSecondes } : {}),
    rule: libelleDuMode(battle.rule?.key, battle.rule?.name?.en_US),
    ...(battle.rule?.key !== undefined ? { ruleKey: battle.rule.key } : {}),
    stage: libelleDuStage(battle.stage?.key, battle.stage?.name?.en_US),
    ...(battle.result != null
      ? { result: battle.result, resultLabel: libelleDuResultat(battle.result) }
      : {}),
    ko: battle.knockout === true,
    ...(lisLeScore(battle) !== undefined ? { score: lisLeScore(battle) } : {}),
    medailles,
    ...(battle.lobby?.key !== undefined
      ? { lobby: libelleDuLobby(battle.lobby.key, battle.lobby.name?.en_US) }
      : {}),
    contexte: lisLeContexte(battle),
    ...(typeof battle["our_team_color"] === "string"
      ? { couleurNous: battle["our_team_color"] }
      : {}),
    ...(typeof battle["their_team_color"] === "string"
      ? { couleurEux: battle["their_team_color"] }
      : {}),
    nous: equipeDe(battle.our_team_members),
    eux: equipeDe(battle.their_team_members),
  };
}
