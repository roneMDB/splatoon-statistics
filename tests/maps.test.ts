import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { chargeLesImagesDeLaMap, chargeLesMaps } from "../src/maps.ts";

let dossier: string;

beforeEach(async () => {
  dossier = await mkdtemp(join(tmpdir(), "maps-"));
  for (const chemin of ["stages/masaba.png", "paysages/masaba.png", "plans/masaba_nawabari.jpg", "plans/masaba_area.png"]) {
    await mkdir(join(dossier, chemin, ".."), { recursive: true });
    await writeFile(join(dossier, chemin), "x");
  }
});

afterEach(() => rm(dossier, { recursive: true, force: true }));

test("chargeLesMaps rend toutes les maps, avec ou sans vignette", async () => {
  const maps = await chargeLesMaps(dossier);
  expect(maps).toHaveLength(26);
  expect(maps.find((map) => map.cle === "masaba")).toEqual({
    cle: "masaba",
    francais: "Pont Esturgeon",
    anglais: "Hammerhead Bridge",
    vignette: "data:image/png;base64,eA==",
  });
  expect(maps.find((map) => map.cle === "zatou")).not.toHaveProperty("vignette");
});

describe("chargeLesImagesDeLaMap", () => {
  test("rend la vue et les plans presents, modes classes d'abord", async () => {
    expect(await chargeLesImagesDeLaMap("masaba", dossier)).toEqual({
      paysage: "data:image/png;base64,eA==",
      plans: [
        { regle: "area", libelle: "Défense de Zone", image: "data:image/png;base64,eA==" },
        { regle: "nawabari", libelle: "Guerre de Territoire", image: "data:image/jpeg;base64,eA==" },
      ],
    });
  });

  test("sans image, la map reste ouvrable", async () => {
    expect(await chargeLesImagesDeLaMap("zatou", dossier)).toEqual({ plans: [] });
  });

  test("refuse une cle qui n'est pas une map", async () => {
    await expect(chargeLesImagesDeLaMap("../secret", dossier)).rejects.toThrow("inconnue");
  });
});
