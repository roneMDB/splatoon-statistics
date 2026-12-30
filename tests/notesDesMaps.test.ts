import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { creeLesNotesDesMaps } from "../src/notesDesMaps.ts";

let dossier: string;
let chemin: string;
beforeEach(async () => {
  dossier = await mkdtemp(join(tmpdir(), "notes-"));
  chemin = join(dossier, "notes-maps.json");
});
afterEach(() => rm(dossier, { recursive: true, force: true }));

test("garde, remplace et efface une note", async () => {
  const notes = creeLesNotesDesMaps(chemin);
  expect(await notes.lis()).toEqual({});
  await notes.enregistre({ cle: "masaba", sujet: "area", texte: "hauteur gauche" });
  await notes.enregistre({ cle: "masaba", sujet: "general", texte: "N-ZAP" });
  expect(await creeLesNotesDesMaps(chemin).lis()).toEqual({ masaba: { area: "hauteur gauche", general: "N-ZAP" } });
  await notes.enregistre({ cle: "masaba", sujet: "area", texte: "  " });
  await notes.enregistre({ cle: "masaba", sujet: "general", texte: "" });
  expect(await notes.lis()).toEqual({});
});

test("des ecritures simultanees ne se perdent pas", async () => {
  const notes = creeLesNotesDesMaps(chemin);
  await Promise.all(["area", "hoko", "asari"].map((sujet) => notes.enregistre({ cle: "zatou", sujet, texte: sujet })));
  expect(await notes.lis()).toEqual({ zatou: { area: "area", hoko: "hoko", asari: "asari" } });
});

test("un fichier illisible est signale et laisse intact", async () => {
  await writeFile(chemin, "{ casse");
  const notes = creeLesNotesDesMaps(chemin);
  await expect(notes.lis()).rejects.toThrow("illisible");
  await expect(notes.enregistre({ cle: "masaba", sujet: "area", texte: "x" })).rejects.toThrow("illisible");
  expect(await readFile(chemin, "utf8")).toBe("{ casse");
});

test("refuse une map ou un mode inconnus, et un texte demesure", async () => {
  const notes = creeLesNotesDesMaps(chemin);
  await expect(notes.enregistre({ cle: "__proto__", sujet: "area", texte: "x" })).rejects.toThrow("inconnue");
  await expect(notes.enregistre({ cle: "masaba", sujet: "autre", texte: "x" })).rejects.toThrow("mode");
  await expect(notes.enregistre({ cle: "masaba", sujet: "area", texte: "x".repeat(5001) })).rejects.toThrow("longue");
});
