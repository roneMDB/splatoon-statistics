/**
 * L'historique en CSV, pour un tableur. Separateur `;` et BOM UTF-8 : c'est
 * ce qu'Excel attend en francais pour ouvrir le fichier d'un double-clic,
 * accents et colonnes compris.
 */

import type { PartieDeLHistorique } from "./historique.ts";

const ENTETES = [
  "Date",
  "Heure",
  "Nature",
  "Lobby",
  "Mode",
  "Stage",
  "Résultat",
  "KO",
  "Arme",
  "Kills",
  "Assists",
  "Morts",
  "Spéciales",
  "Peinture",
  "Œufs d'or",
  "Vagues",
  "Statut",
  "Lien",
];

const RESULTATS: Record<string, string> = {
  Victory: "Victoire",
  Defeat: "Défaite",
  Draw: "Égalité",
  Clear: "Réussi",
};

const STATUTS: Record<PartieDeLHistorique["statut"], string> = {
  envoi: "envoi en cours",
  envoyee: "envoyée",
  deja: "déjà sur stat.ink",
  echec: "échec de l'envoi",
};

/** Une cellule : entre guillemets si elle contient un separateur, un guillemet ou un saut de ligne. */
function cellule(valeur: string | number | undefined): string {
  if (valeur === undefined) return "";
  const texte = String(valeur);
  return /[;"\n\r]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

const deuxChiffres = (nombre: number) => String(nombre).padStart(2, "0");

/** `parties` en CSV, dates et heures locales. */
export function enCsv(parties: readonly PartieDeLHistorique[]): string {
  const lignes = [ENTETES.join(";")];
  for (const partie of parties) {
    const debut = partie.debut === undefined ? undefined : new Date(partie.debut);
    const c = partie.chiffres ?? {};
    lignes.push(
      [
        debut === undefined ? undefined : `${debut.getFullYear()}-${deuxChiffres(debut.getMonth() + 1)}-${deuxChiffres(debut.getDate())}`,
        debut === undefined ? undefined : `${deuxChiffres(debut.getHours())}:${deuxChiffres(debut.getMinutes())}`,
        partie.nature === "job" ? "Salmon Run" : "Match",
        partie.lobby,
        partie.regle,
        partie.stage,
        partie.resultat === undefined ? undefined : (RESULTATS[partie.resultat] ?? partie.resultat),
        partie.ko === undefined ? undefined : partie.ko ? "oui" : "non",
        partie.arme,
        c.kill,
        c.assist,
        c.death,
        c.special,
        c.inked,
        c.oeufs,
        c.vagues,
        STATUTS[partie.statut],
        partie.url,
      ]
        .map(cellule)
        .join(";"),
    );
  }
  return `﻿${lignes.join("\r\n")}\r\n`;
}
