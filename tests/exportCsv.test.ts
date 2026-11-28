import { describe, expect, test } from "vitest";
import { enCsv } from "../src/exportCsv.ts";

describe("enCsv", () => {
  test("BOM, separateur point-virgule, valeurs traduites, guillemets si besoin", () => {
    const csv = enCsv([
      {
        nature: "battle",
        id: "u-1",
        debut: new Date(2026, 10, 27, 21, 5).toISOString(),
        regle: "Défense de Zone",
        stage: "Pont Esturgeon",
        lobby: "Match anarchie (ouvert)",
        resultat: "Victory",
        ko: true,
        arme: "N-ZAP 85",
        chiffres: { kill: 4, death: 3 },
        statut: "envoyee",
        url: "https://stat.ink/x",
        source: "statink",
      },
      { nature: "job", id: "j-1", resultat: "Clear", stage: 'Le "quai"; nord', statut: "echec", source: "veille" },
    ]);
    expect(csv.startsWith("﻿Date;Heure;Nature")).toBe(true);
    const lignes = csv.slice(1).split("\r\n");
    expect(lignes[1]).toBe(
      "2026-11-27;21:05;Match;Match anarchie (ouvert);Défense de Zone;Pont Esturgeon;Victoire;oui;N-ZAP 85;4;;3;;;;;envoyée;https://stat.ink/x",
    );
    expect(lignes[2]).toBe(';;Salmon Run;;;"Le ""quai""; nord";Réussi;;;;;;;;;;échec de l\'envoi;');
    expect(lignes[3]).toBe("");
  });
});
