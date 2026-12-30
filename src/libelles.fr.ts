/**
 * Vocabulaire francais du jeu : modes, stages, resultats, medailles.
 *
 * Sert les trois surfaces qui affichent du texte - le compte rendu, la fenetre
 * et la ligne de commande - et vit donc a la racine du noyau plutot que dans
 * `report/`.
 *
 * stat.ink ne publie que l'anglais et le japonais, y compris sur ses
 * referentiels (`/api/v3/rule`, `/api/v3/stage`) : le francais n'existe donc
 * nulle part dans les donnees, et doit vivre ici.
 *
 * Les stages viennent des fichiers de localisation officiels du jeu
 * (splatoon3.ink), joints aux cles stat.ink par leur nom anglais, et sont
 * confirmes mot pour mot par sendou.ink. Les modes en reprennent la casse
 * competitive (sendou.ink), qui met une majuscule aux mots pleins. Les armes
 * vivent dans `armes.fr.ts`, assez nombreuses pour meriter leur fichier.
 *
 * Les medailles vivent dans `medailles.fr.ts`, d'apres le wiki francais du
 * jeu : stat.ink ne leur donne pas de cle, seulement un libelle deja formate.
 *
 * Toute table est faillible : une cle inconnue retombe sur le libelle anglais
 * du payload plutot que de faire echouer le compte rendu. Une nouvelle carte
 * s'affichera donc en anglais en attendant d'etre ajoutee ici, ce qui est
 * exactement le comportement voulu.
 */

import { nomFrancaisDeLArme } from "./armes.fr.ts";
import { nomFrancaisDeLaMedaille } from "./medailles.fr.ts";

/**
 * Modes de jeu, par cle stat.ink.
 *
 * Le nom anglais est rappele en commentaire : les deux modes a objectif mobile
 * s'echangent facilement de traduction. C'est la tour (« Tower Control ») qui
 * est une expedition, et le porteur de bazooka (« Rainmaker ») qui est une
 * mission. Verifie contre les fichiers de localisation du jeu.
 */
const MODES: Record<string, string> = {
  nawabari: "Guerre de Territoire", // Turf War
  area: "Défense de Zone", // Splat Zones
  yagura: "Expédition Risquée", // Tower Control
  hoko: "Mission Bazookarpe", // Rainmaker
  asari: "Pluie de Palourdes", // Clam Blitz
  tricolor: "Guerre de Territoire tricolore", // Tricolor Turf War
};

/** Stages, par cle stat.ink, dans leur ordre d'arrivee dans le jeu. */
const STAGES: Record<string, { francais: string; anglais: string }> = {
  yunohana: { francais: "Canyon aux colonnes", anglais: "Scorch Gorge" },
  gonzui: { francais: "Banlieue Balibot", anglais: "Eeltail Alley" },
  kinmedai: { francais: "Galeries Guppy", anglais: "Museum d'Alfonsino" },
  mategai: { francais: "Réservoir Rigadelle", anglais: "Undertow Spillway" },
  namero: { francais: "Casse Rascasse", anglais: "Mincemeat Metalworks" },
  yagara: { francais: "Marché Grefin", anglais: "Hagglefish Market" },
  masaba: { francais: "Pont Esturgeon", anglais: "Hammerhead Bridge" },
  mahimahi: { francais: "Club Ca$halot", anglais: "Mahi-Mahi Resort" },
  zatou: { francais: "Supermarché Cétacé", anglais: "MakoMart" },
  chozame: { francais: "Chantier Narval", anglais: "Sturgeon Shipyard" },
  amabi: { francais: "Institut Calam'arts", anglais: "Inkblot Art Academy" },
  sumeshi: { francais: "Parc Carapince", anglais: "Wahoo World" },
  hirame: { francais: "Lotissement Filament", anglais: "Flounder Heights" },
  kusaya: { francais: "Sources Sauret", anglais: "Brinewater Springs" },
  manta: { francais: "Manta Maria", anglais: "Manta Maria" },
  nampla: { francais: "Ruines Uma'mi", anglais: "Um'ami Ruins" },
  taraport: { francais: "Halles de Port-merlu", anglais: "Barnacle & Dime" },
  kombu: { francais: "Piste Méroule", anglais: "Humpback Pump Track" },
  takaashi: { francais: "Quartier Crabe-ciels", anglais: "Crableg Capital" },
  ohyo: { francais: "Chaland Flétan", anglais: "Shipshape Cargo Co." },
  negitoro: { francais: "Mine marine", anglais: "Bluefin Depot" },
  baigai: { francais: "Arène Méca-ramen", anglais: "Robo ROM-en" },
  kajiki: { francais: "Terminal Rorqual", anglais: "Marlin Airport" },
  ryugu: { francais: "Gare Aiguillat", anglais: "Lemuria Hub" },
  decaline: { francais: "Passage Turbot", anglais: "Urchin Underpass" },
  grand_arena: { francais: "Clabousse Arena", anglais: "Grand Splatlands Bowl" },
};

/** Libelle francais d'un mode, ou son nom anglais si la cle est inconnue. */
export function libelleDuMode(cle: string | undefined, anglais?: string): string {
  return (cle !== undefined ? MODES[cle] : undefined) ?? anglais ?? cle ?? "mode inconnu";
}

/**
 * Nomme une arme dans les deux langues.
 *
 * Elles cohabitent parce que les deux circulent : le francais est ce
 * qu'affiche le jeu, l'anglais ce qu'emploient la communaute competitive et
 * tous les outils d'analyse. Quand les deux coincident, ou que le francais
 * manque, un seul suffit.
 *
 * Quatorze armes portent deja une parenthese en francais (« Fusil d'Ordre
 * (réplique) ») : pour celles-la, l'anglais est introduit par un tiret, faute
 * de quoi le libelle finirait sur deux parentheses accolees.
 */
export function libelleDeLArme(francais: string, anglais?: string): string {
  if (anglais === undefined || anglais === francais) return francais;
  return francais.includes("(")
    ? `${francais} — ${anglais}`
    : `${francais} (${anglais})`;
}

/** Nom francais d'une arme, ou son nom anglais a defaut. */
export function nomDeLArme(cle: string | undefined, anglais?: string): string {
  return nomFrancaisDeLArme(cle) ?? anglais ?? cle ?? "arme inconnue";
}

/**
 * Numero SplatNet d'un stage (`VsStage-10`, sans son prefixe) -> sa cle
 * stat.ink. C'est le numero que s3s envoie a stat.ink, et que le pilote de la
 * veille relaie. Releve dans les alias de `https://stat.ink/api/v3/stage`.
 */
const STAGES_SPLATNET: Record<string, string> = {
  "1": "yunohana", // Scorch Gorge
  "2": "gonzui", // Eeltail Alley
  "3": "yagara", // Hagglefish Market
  "4": "mategai", // Undertow Spillway
  "5": "nampla", // Um'ami Ruins
  "6": "namero", // Mincemeat Metalworks
  "7": "kusaya", // Brinewater Springs
  "8": "taraport", // Barnacle & Dime
  "9": "hirame", // Flounder Heights
  "10": "masaba", // Hammerhead Bridge
  "11": "kinmedai", // Museum d'Alfonsino
  "12": "mahimahi", // Mahi-Mahi Resort
  "13": "amabi", // Inkblot Art Academy
  "14": "chozame", // Sturgeon Shipyard
  "15": "zatou", // MakoMart
  "16": "sumeshi", // Wahoo World
  "17": "kombu", // Humpback Pump Track
  "18": "manta", // Manta Maria
  "19": "takaashi", // Crableg Capital
  "20": "ohyo", // Shipshape Cargo Co.
  "21": "baigai", // Robo ROM-en
  "22": "negitoro", // Bluefin Depot
  "23": "kajiki", // Marlin Airport
  "24": "ryugu", // Lemuria Hub
  "25": "grand_arena", // Grand Splatlands Bowl
  "26": "decaline", // Urchin Underpass
  "107": "grand_arena", // Grand Splatlands Bowl
};

/** Cle stat.ink d'un stage, depuis son numero SplatNet ; `undefined` s'il est inconnu. */
export function cleDuStageSplatnet(numero: string): string | undefined {
  return Object.hasOwn(STAGES_SPLATNET, numero) ? STAGES_SPLATNET[numero] : undefined;
}

/** Libelle francais d'un stage, ou son nom anglais si la cle est inconnue. */
export function libelleDuStage(cle: string | undefined, anglais?: string): string {
  return (cle !== undefined ? STAGES[cle]?.francais : undefined) ?? anglais ?? cle ?? "stage inconnu";
}

/** Tous les stages, avec leur nom dans les deux langues, par ordre alphabetique francais. */
export function stagesConnus(): { cle: string; francais: string; anglais: string }[] {
  return Object.entries(STAGES)
    .map(([cle, noms]) => ({ cle, ...noms }))
    .sort((a, b) => a.francais.localeCompare(b.francais, "fr"));
}

/** Lobbies, tels que stat.ink les nomme, sous leur nom francais en jeu. */
const LOBBIES: Record<string, string> = {
  regular: "Match classique",
  bankara_challenge: "Match anarchie (série)",
  bankara_open: "Match anarchie (ouvert)",
  xmatch: "Match X",
  event: "Match challenge",
  splatfest_challenge: "Festival (défi)",
  splatfest_open: "Festival (ouvert)",
  private: "Match privé",
  // Filtres de recherche de stat.ink, qui regroupent plusieurs lobbies.
  "!private": "Tout sauf les matchs privés",
  "@bankara": "Match anarchie (série et ouvert)",
  "@splatfest": "Festival (défi et ouvert)",
};

/** Libelle francais d'un lobby, ou son nom anglais si la cle est inconnue. */
export function libelleDuLobby(cle: string | undefined, anglais?: string): string {
  return (cle !== undefined ? LOBBIES[cle] : undefined) ?? anglais ?? cle ?? "lobby inconnu";
}

/** Resultats d'une manche, tels que stat.ink les nomme. */
const RESULTATS: Record<string, string> = {
  win: "Victoire",
  lose: "Défaite",
  draw: "Match nul",
};

/**
 * Libelle francais d'un resultat de manche.
 *
 * La valeur brute (`win`, `lose`) reste utilisee ailleurs comme cle technique,
 * pour la mise en forme : c'est le libelle seul qui est traduit.
 */
export function libelleDuResultat(resultat: string | undefined): string {
  return (resultat !== undefined ? RESULTATS[resultat] : undefined) ?? resultat ?? "—";
}

/**
 * Traduit une medaille telle que stat.ink la donne, rang compris.
 *
 * « #1 Splat Assister » devient « № 1 du coup de main ». La traduction porte
 * sur le libelle entier : en francais le rang n'est pas toujours en tete
 * (« Cible privilegiee № 1 »), le separer du corps donnerait des libelles
 * faux. Une medaille inconnue garde son libelle anglais plutot que de
 * disparaitre.
 */
export function libelleDeLaMedaille(medaille: string): string {
  const brut = medaille.trim();
  return nomFrancaisDeLaMedaille(brut) ?? brut;
}
