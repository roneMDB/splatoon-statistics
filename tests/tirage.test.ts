import { describe, expect, test } from "vitest";
import { enTexte, tireAuSort } from "../src/electron/renderer/tirage.js";

/** Hasard reproductible (mulberry32). */
function hasard(graine: number) {
  return () => {
    graine = (graine + 0x6d2b79f5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const maps = Array.from({ length: 25 }, (_, rang) => `map${rang}`);
const modes = ["area", "yagura", "hoko", "asari"];

describe("tireAuSort", () => {
  test("jamais deux fois la meme map, modes repartis et jamais deux fois de suite", () => {
    for (let graine = 0; graine < 200; graine += 1) {
      const serie = tireAuSort({ maps, modes, nombre: 10, hasard: hasard(graine) });
      expect(serie).toHaveLength(10);
      expect(new Set(serie.map((m) => m.cle)).size).toBe(10);
      serie.forEach((m, rang) => expect(m.regle).not.toBe(serie[rang - 1]?.regle));
      const comptes = modes.map((mode) => serie.filter((m) => m.regle === mode).length);
      expect(Math.max(...comptes) - Math.min(...comptes)).toBeLessThanOrEqual(1);
    }
  });

  test("un seul mode, aucun mode, plus de manches que de maps", () => {
    expect(tireAuSort({ maps, modes: ["area"], nombre: 3 }).map((m) => m.regle)).toEqual(["area", "area", "area"]);
    expect(tireAuSort({ maps, modes: [], nombre: 3 })).toEqual([]);
    expect(tireAuSort({ maps, modes, nombre: 40 })).toHaveLength(25);
  });
});

test("enTexte donne une liste prete pour Discord", () => {
  const noms = { masaba: { francais: "Pont Esturgeon", anglais: "Hammerhead Bridge" }, manta: { francais: "Manta Maria", anglais: "Manta Maria" } };
  expect(
    enTexte(
      [{ cle: "masaba", regle: "area" }, { cle: "manta", regle: "hoko" }],
      (cle) => noms[cle as keyof typeof noms],
      (regle) => regle.toUpperCase(),
    ),
  ).toBe("1. **AREA** — Pont Esturgeon (Hammerhead Bridge)\n2. **HOKO** — Manta Maria");
});
