import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { creeLesFacteurs, PAUSE_APRES_ECHEC_MS, VALIDITE_DES_FACTEURS_MS } from "../src/electron/facteursHandler.ts";
import { criteresDesArmes, lisLesFacteurs, notesDeLaManche, type FacteursDesArmes } from "../src/notePerf.ts";

const REPONSE = {
  facteurs: { "Arme A": { k: 3, a: 1, m: 1, s: 1, e: 1 }, "Arme d’Ordre": { k: 1, a: 1, m: 1, s: 1, e: 1 } },
  regles: { plafondMorts: 2 },
};
const facteurs = lisLesFacteurs(REPONSE) as FacteursDesArmes;
const joueur = (nomDeLArme: string, kill: number, death = 4) => ({ nomDeLArme, kill, death, assist: 2, special: 3, inked: 1000 });

describe("notesDeLaManche", () => {
  test("chacun a ce que son arme fait d'habitude : tout le monde a 1", () => {
    const notes = notesDeLaManche([joueur("Arme A", 9), joueur("arme d'ordre", 3)], facteurs);
    expect(notes.map((note) => note.valeur)).toEqual([expect.closeTo(1), expect.closeTo(1)]);
    expect(notes[0]?.parts.kill.attendu).toBe(9);
    expect(notes[1]).toMatchObject({ armeConnue: true, sur: 2 });
  });

  test("a eliminations egales, l'arme dont on attend moins est mieux notee", () => {
    const [a, b] = notesDeLaManche([joueur("Arme A", 6), joueur("Arme d'Ordre", 6)], facteurs);
    // Attendu 9 et 3 : 0,7 + 0,3 x 7/10, et 0,7 + 0,3 x 7/4.
    expect(a?.valeur).toBeCloseTo(0.91);
    expect(b?.valeur).toBeCloseTo(1.225);
    expect([a?.place, b?.place]).toEqual([2, 1]);
  });

  test("mourir moins que prevu monte la note, dans la limite du plafond du site", () => {
    const notes = notesDeLaManche([joueur("Arme d'Ordre", 3, 0), joueur("Arme d'Ordre", 3, 20)], facteurs);
    // Attendu 10 : 11/1 plafonne a 2, et 11/21.
    expect(notes[0]?.valeur).toBeCloseTo(0.75 + 0.25 * 2);
    expect(notes[1]?.valeur).toBeCloseTo(0.75 + (0.25 * 11) / 21);
  });

  test("le detail explique la note : 1 plus la somme des effets", () => {
    const notes = notesDeLaManche([joueur("Arme A", 6, 0), joueur("Arme d'Ordre", 6, 20)], facteurs);
    for (const { valeur, parts } of notes) {
      expect(1 + Object.values(parts).reduce((somme, { effet }) => somme + effet, 0)).toBeCloseTo(valeur);
    }
    expect(notes[0]?.parts.kill).toMatchObject({ facteur: 3, attendu: 9, poids: 0.3, plafonne: false });
    expect(notes[0]?.parts.kill.rapport).toBeCloseTo(0.7);
    expect(notes[0]?.parts.kill.effet).toBeCloseTo(-0.09);
    // Attendu 10 morts, aucune : 11 fois mieux, retenu a 2 par le plafond.
    expect(notes[0]?.parts.death).toMatchObject({ rapport: 2, plafonne: true, effet: 0.25 });
  });

  test("une arme inconnue compte comme moyenne ; une manche vide n'a pas de note", () => {
    expect(notesDeLaManche([joueur("Nouvelle", 3)], facteurs)[0]).toMatchObject({ armeConnue: false, valeur: 1 });
    expect(notesDeLaManche([], facteurs)).toEqual([]);
  });

  test("une reponse d'une autre forme est refusee", () => {
    for (const brut of [null, {}, { facteurs: {} }, { facteurs: "x" }]) expect(lisLesFacteurs(brut)).toBeUndefined();
  });
});

describe("criteresDesArmes", () => {
  test("chaque arme sous son nom d'origine, avec mes parties, le nombre de manches et la date", () => {
    const lus = lisLesFacteurs({ ...REPONSE, manches: 2125, calculeLe: "2026-12-27T18:22:45.160Z" }) as FacteursDesArmes;
    const criteres = criteresDesArmes(lus, ["Arme d'Ordre", "arme d'ordre", "Autre"]);
    expect(criteres).toMatchObject({ manches: 2125, calculeLe: "2026-12-27T18:22:45.160Z" });
    expect(criteres.armes.map(({ nom, jouees }) => [nom, jouees])).toEqual([["Arme A", 0], ["Arme d’Ordre", 2]]);
    expect(criteres.armes[0]?.facteurs.kill).toBe(3);
    expect(Object.values(criteres.poids).reduce((somme, poids) => somme + poids)).toBeCloseTo(1);
  });

  test("chaque arme connue porte sa cle et son nom anglais, meme nommee en anglais par le site", () => {
    const mesures = { k: 1, a: 1, m: 1, s: 1, e: 1 };
    const lus = lisLesFacteurs({
      ...REPONSE,
      facteurs: { Liquidateur: mesures, "Plastic-Bottle Shot Replica": mesures, Nouvelle: mesures },
    }) as FacteursDesArmes;
    const { armes } = criteresDesArmes(lus, []);
    expect(armes[0]).toMatchObject({ nom: "Liquidateur", cle: "sshooter", anglais: "Splattershot" });
    expect(armes[1]).toMatchObject({ cle: "petshooter_replica" });
    expect(armes[2]).not.toHaveProperty("cle");
  });

  test("une date illisible est ignoree", () => {
    expect(lisLesFacteurs({ ...REPONSE, calculeLe: "hier" })).not.toHaveProperty("calculeLe");
  });
});

describe("creeLesFacteurs", () => {
  const nouveau = async () => join(await mkdtemp(join(tmpdir(), "facteurs-")), "cache.json");

  test("lus une fois, gardes sur disque, relus apres un jour", async () => {
    const chemin = await nouveau();
    let heure = 1_000_000_000_000;
    const telecharge = vi.fn(async () => JSON.stringify(REPONSE));
    const { lis, derniereLecture } = creeLesFacteurs({ chemin, telecharge, horloge: () => heure });
    expect(derniereLecture()).toBeUndefined();
    await Promise.all([lis(), lis()]);
    expect(derniereLecture()).toBe(new Date(heure).toISOString());
    expect((await lis())?.parArme.size).toBe(2);
    expect(telecharge).toHaveBeenCalledTimes(1);
    expect(JSON.parse(await readFile(chemin, "utf8"))).toMatchObject({ le: heure });

    const { lis: autre } = creeLesFacteurs({ chemin, telecharge, horloge: () => heure });
    expect((await autre())?.plafondMorts).toBe(2);
    expect(telecharge).toHaveBeenCalledTimes(1);
    heure += VALIDITE_DES_FACTEURS_MS;
    expect(await autre()).toBeDefined();
    expect(telecharge).toHaveBeenCalledTimes(2);
  });

  test("site injoignable : pas de note, pas d'erreur, et pas d'essai a chaque depliage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let heure = 1_000_000_000_000;
    const telecharge = vi.fn(async () => Promise.reject(new Error("hors ligne")));
    const { lis } = creeLesFacteurs({ chemin: await nouveau(), telecharge, horloge: () => heure });
    expect(await lis()).toBeUndefined();
    expect(await lis()).toBeUndefined();
    expect(telecharge).toHaveBeenCalledTimes(1);
    heure += PAUSE_APRES_ECHEC_MS;
    await lis();
    expect(telecharge).toHaveBeenCalledTimes(2);
  });

  test("mise a jour a la main : relit sans attendre un jour ; un echec est dit et garde les anciens", async () => {
    let reponse: () => Promise<string> = async () => JSON.stringify(REPONSE);
    const telecharge = vi.fn(() => reponse());
    const { lis, metsAJour } = creeLesFacteurs({ chemin: await nouveau(), telecharge });
    await lis();
    reponse = async () => JSON.stringify({ facteurs: { "Arme A": { k: 2 } } });
    expect((await metsAJour()).armes).toHaveLength(1);
    expect(telecharge).toHaveBeenCalledTimes(2);

    reponse = async () => Promise.reject(new Error("HTTP 503"));
    await expect(metsAJour()).rejects.toThrow("HTTP 503");
    expect((await lis())?.armes).toHaveLength(1);
  });
});
