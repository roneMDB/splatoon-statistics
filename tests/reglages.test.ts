import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  chargeLesReglages,
  DESCRIPTION_DES_SEUILS,
  ecartAuxDefauts,
  enregistreLesReglages,
  REGLAGES,
  REGLAGES_PAR_DEFAUT,
  valideLesReglages,
} from "../src/reglages.ts";

describe("valideLesReglages", () => {
  test("un objet vide donne les valeurs par defaut", () => {
    expect(valideLesReglages({})).toEqual(REGLAGES_PAR_DEFAUT);
  });

  test("ne change que ce qui est ecrit, jusque dans les objets imbriques", () => {
    const reglages = valideLesReglages({
      utilisateur: "  Bloup ",
      dossiers: { planches: "ailleurs/planches" },
      seuils: { medaillesCitees: 6 },
    });

    expect(reglages.utilisateur).toBe("Bloup");
    expect(reglages.dossiers).toEqual({ ...REGLAGES_PAR_DEFAUT.dossiers, planches: "ailleurs/planches" });
    expect(reglages.seuils).toEqual({ ...REGLAGES_PAR_DEFAUT.seuils, medaillesCitees: 6 });
  });

  test("ne modifie jamais les valeurs par defaut", () => {
    valideLesReglages({ typesDeSession: ["tournoi"], seuils: { medaillesCitees: 9 } });
    expect(REGLAGES_PAR_DEFAUT.typesDeSession).toContain("intra");
    expect(REGLAGES_PAR_DEFAUT.seuils.medaillesCitees).toBe(4);
  });

  test("remet les sections par defaut dans l'ordre du document", () => {
    expect(valideLesReglages({ sectionsParDefaut: ["scouting", "courbe"] }).sectionsParDefaut).toEqual([
      "courbe",
      "scouting",
    ]);
    expect(valideLesReglages({ sectionsParDefaut: [] }).sectionsParDefaut).toEqual([]);
  });

  test("refuse une clé inconnue en la nommant, a tous les niveaux", () => {
    expect(() => valideLesReglages({ utilisateurs: "Gloup" })).toThrow(/clé inconnue "utilisateurs"/);
    expect(() => valideLesReglages({ dossiers: { session: "x" } })).toThrow(/"dossiers" : clé inconnue "session"/);
    expect(() => valideLesReglages({ seuils: { serieFinale: 3 } })).toThrow(/"seuils" : clé inconnue "serieFinale"/);
  });

  test.each([
    [{ utilisateur: "" }, /"utilisateur" : texte non vide/],
    [{ typesDeSession: [] }, /liste non vide/],
    [{ typesDeSession: ["Open"] }, /"Open" n'est pas un type valide/],
    [{ typesDeSession: ["intra", "intra"] }, /"intra" apparaît deux fois/],
    [{ sectionsParDefaut: ["bilan"] }, /section inconnue "bilan"/],
    [{ enteteParDefaut: "oui" }, /true ou false/],
    [{ fenetreSansBarres: 1 }, /"fenetreSansBarres" : true ou false/],
    [{ dossiers: { pictos: "" } }, /dossiers"\.pictos : texte non vide/],
    [{ seuils: { medaillesCitees: 0 } }, /medaillesCitees : entier au moins égal à 1/],
    [{ seuils: { serieFinaleMinimale: 2.5 } }, /serieFinaleMinimale : entier/],
    [{ seuils: { partDeSessionReguliere: 1.5 } }, /partDeSessionReguliere : nombre entre 0/],
    [[], /un objet JSON est attendu/],
  ])("refuse %j", (brut, message) => {
    expect(() => valideLesReglages(brut)).toThrow(message);
  });
});

describe("chargeLesReglages", () => {
  let dossier: string;
  beforeEach(async () => {
    dossier = await mkdtemp(join(tmpdir(), "reglages-"));
  });
  afterEach(async () => {
    await rm(dossier, { recursive: true, force: true });
  });

  test("un fichier absent donne les valeurs par defaut", () => {
    expect(chargeLesReglages(join(dossier, "absent.json"))).toEqual(REGLAGES_PAR_DEFAUT);
  });

  test("un chemin vide desactive la lecture", () => {
    expect(chargeLesReglages("")).toEqual(REGLAGES_PAR_DEFAUT);
  });

  test("lit et valide le fichier", async () => {
    const chemin = join(dossier, "settings.json");
    await writeFile(chemin, JSON.stringify({ typesDeSession: ["intra", "tournoi"] }));
    expect(chargeLesReglages(chemin).typesDeSession).toEqual(["intra", "tournoi"]);
  });

  test("un JSON casse est une erreur qui nomme le fichier, pas un retour discret aux defauts", async () => {
    const chemin = join(dossier, "settings.json");
    await writeFile(chemin, "{ utilisateur: Gloup }");
    expect(() => chargeLesReglages(chemin)).toThrow(/settings\.json : JSON invalide/);
  });
});

test("les tests tournent sur les reglages par defaut, quel que soit le settings.json local", () => {
  expect(REGLAGES).toEqual(REGLAGES_PAR_DEFAUT);
});

test("le fichier d'exemple est valide et montre toutes les valeurs par defaut", () => {
  const exemple = JSON.parse(readFileSync("settings.exemple.json", "utf8"));
  expect(valideLesReglages(exemple)).toEqual(REGLAGES_PAR_DEFAUT);
  expect(exemple).toEqual(REGLAGES_PAR_DEFAUT);
});

describe("ecartAuxDefauts", () => {
  test("des reglages par defaut ne donnent rien a ecrire", () => {
    expect(ecartAuxDefauts(structuredClone(REGLAGES_PAR_DEFAUT))).toEqual({});
  });

  test("ne garde que ce qui differe, y compris dans les objets imbriques", () => {
    const reglages = valideLesReglages({
      utilisateur: "Bloup",
      enteteParDefaut: true,
      dossiers: { pictos: "ailleurs" },
      seuils: { medaillesCitees: 6, serieFinaleMinimale: 3 },
    });
    expect(ecartAuxDefauts(reglages)).toEqual({
      utilisateur: "Bloup",
      enteteParDefaut: true,
      dossiers: { pictos: "ailleurs" },
      seuils: { medaillesCitees: 6 },
    });
  });
});

describe("enregistreLesReglages", () => {
  let dossier: string;
  beforeEach(async () => {
    dossier = await mkdtemp(join(tmpdir(), "reglages-"));
  });
  afterEach(async () => {
    await rm(dossier, { recursive: true, force: true });
  });

  test("ecrit l'ecart aux defauts, relisible tel quel", async () => {
    const chemin = join(dossier, "settings.json");
    const complets = await enregistreLesReglages(
      { ...REGLAGES_PAR_DEFAUT, typesDeSession: ["intra", "tournoi"] },
      chemin,
    );

    expect(JSON.parse(await readFile(chemin, "utf8"))).toEqual({ typesDeSession: ["intra", "tournoi"] });
    expect(chargeLesReglages(chemin)).toEqual(complets);
  });

  test("n'ecrit rien quand la validation echoue", async () => {
    const chemin = join(dossier, "settings.json");
    await writeFile(chemin, '{ "utilisateur": "Avant" }');
    await expect(enregistreLesReglages({ seuils: { medaillesCitees: 0 } }, chemin)).rejects.toThrow(
      /medaillesCitees/,
    );
    expect(await readFile(chemin, "utf8")).toBe('{ "utilisateur": "Avant" }');
  });

  test("refuse d'ecrire quand la lecture est desactivee", async () => {
    await expect(enregistreLesReglages({}, "")).rejects.toThrow(/désactivée/);
  });
});

test("chaque seuil a sa description a l'ecran", () => {
  expect(Object.keys(DESCRIPTION_DES_SEUILS).sort()).toEqual(Object.keys(REGLAGES_PAR_DEFAUT.seuils).sort());
  for (const description of Object.values(DESCRIPTION_DES_SEUILS)) {
    expect(description.libelle.length).toBeGreaterThan(0);
    expect(description.explication.length).toBeGreaterThan(40);
  }
});

describe("objectifsParArme", () => {
  test("accepte une borne seule ou les deux", () => {
    const reglages = valideLesReglages({
      objectifsParArme: { nzap85: { mortsMax: 5, speciauxMin: 6 }, "52gal": { mortsMax: 0 } },
    });
    expect(reglages.objectifsParArme).toEqual({
      nzap85: { mortsMax: 5, speciauxMin: 6 },
      "52gal": { mortsMax: 0 },
    });
  });

  test.each([
    [{ nzap85: { mortsMax: 5, elimMin: 3 } }, /clé inconnue "elimMin"/],
    [{ nzap85: { mortsMax: -1 } }, /"objectifsParArme"\.nzap85\.mortsMax : entier positif ou nul/],
    [{ nzap85: { speciauxMin: 2.5 } }, /speciauxMin : entier positif ou nul/],
    [{ nzap85: {} }, /nzap85 : au moins un objectif attendu/],
    [{ "N-ZAP 85": { mortsMax: 5 } }, /n'est pas une clé d'arme/],
    [[], /objet attendu/],
  ])("refuse %j", (objectifsParArme, message) => {
    expect(() => valideLesReglages({ objectifsParArme })).toThrow(message);
  });

  test("s'ecrit en entier, meme si le defaut est vide", () => {
    const reglages = valideLesReglages({ objectifsParArme: { nzap85: { speciauxMin: 6 } } });
    expect(ecartAuxDefauts(reglages)).toEqual({ objectifsParArme: { nzap85: { speciauxMin: 6 } } });
  });
});

describe("sauvegarde", () => {
  test("accepte un dossier vide, qui vaut Google Drive, et nettoie les espaces", () => {
    expect(valideLesReglages({ sauvegarde: { dossier: "" } }).sauvegarde).toEqual({ automatique: true, dossier: "" });
    expect(valideLesReglages({ sauvegarde: { automatique: false, dossier: " D:\\Sauvegardes " } }).sauvegarde).toEqual({
      automatique: false,
      dossier: "D:\\Sauvegardes",
    });
  });

  test.each([
    [{ automatique: "oui" }, /"sauvegarde"\.automatique : true ou false/],
    [{ dossier: 3 }, /"sauvegarde"\.dossier : texte attendu/],
    [{ heure: "20:00" }, /clé inconnue "heure"/],
    [true, /objet attendu/],
  ])("refuse %j", (sauvegarde, message) => {
    expect(() => valideLesReglages({ sauvegarde })).toThrow(message);
  });

  test("ne s'ecrit que si elle differe des defauts", () => {
    const reglages = valideLesReglages({ sauvegarde: { automatique: false } });
    expect(ecartAuxDefauts(reglages)).toEqual({ sauvegarde: { automatique: false } });
  });
});

describe("veille", () => {
  test("lance s3s-sync en veille par defaut, dans la distribution WSL par defaut, des l'ouverture", () => {
    expect(valideLesReglages({}).veille).toEqual({
      commande: "s3s-sync -r -M 60",
      distribution: "",
      auDemarrage: true,
      heureDeDemarrage: "",
      arretApresMinutes: 0,
    });
  });

  test("accepte une autre commande et une distribution nommee, espaces de bord retires", () => {
    expect(valideLesReglages({ veille: { commande: " s3s-sync -r -M 120 ", distribution: " Ubuntu-24.04 " } }).veille).toEqual({
      commande: "s3s-sync -r -M 120",
      distribution: "Ubuntu-24.04",
      auDemarrage: true,
      heureDeDemarrage: "",
      arretApresMinutes: 0,
    });
  });

  test("le lancement a l'ouverture se coupe", () => {
    expect(valideLesReglages({ veille: { auDemarrage: false } }).veille.auDemarrage).toBe(false);
  });

  test.each([
    [{ commande: "" }, /"veille"\.commande : texte non vide/],
    [{ distribution: "Ubuntu; rm -rf ~" }, /"veille"\.distribution : nom de distribution WSL/],
    [{ distribution: 3 }, /"veille"\.distribution/],
    [{ auDemarrage: "oui" }, /"veille"\.auDemarrage : true ou false attendu/],
    [{ intervalle: 60 }, /clé inconnue "intervalle"/],
    [{ heureDeDemarrage: "25:00" }, /heureDeDemarrage : heure HH:MM/],
    [{ arretApresMinutes: -1 }, /arretApresMinutes : entier de 0 a 600/],
    ["s3s-sync", /objet attendu/],
  ])("refuse %j", (veille, message) => {
    expect(() => valideLesReglages({ veille })).toThrow(message);
  });

  test("ne s'ecrit que si elle differe des defauts", () => {
    const reglages = valideLesReglages({ veille: { commande: "s3s-sync -r -M 120" } });
    expect(ecartAuxDefauts(reglages)).toEqual({ veille: { commande: "s3s-sync -r -M 120" } });
  });
});

describe("veille programmee, notifications, Discord, club", () => {
  test("heure de demarrage et arret apres inactivite", () => {
    expect(valideLesReglages({ veille: { heureDeDemarrage: " 21:00 ", arretApresMinutes: 45 } }).veille).toMatchObject({
      heureDeDemarrage: "21:00",
      arretApresMinutes: 45,
    });
  });

  test("notifications actives par defaut, coupables", () => {
    expect(valideLesReglages({}).notifications).toBe(true);
    expect(valideLesReglages({ notifications: false }).notifications).toBe(false);
    expect(() => valideLesReglages({ notifications: "non" })).toThrow(/"notifications" : true ou false/);
  });

  test("webhook Discord : vide ou une adresse de webhook, rien d'autre", () => {
    const adresse = "https://discord.com/api/webhooks/123456/abc-DEF_1";
    expect(valideLesReglages({ discord: { webhook: ` ${adresse} ` } }).discord.webhook).toBe(adresse);
    expect(valideLesReglages({}).discord.webhook).toBe("");
    expect(() => valideLesReglages({ discord: { webhook: "https://example.com/x" } })).toThrow(/webhook : adresse https/);
  });

  test("comptes du club : pseudos sans @, sans doublon", () => {
    expect(valideLesReglages({ club: { comptes: ["@Bloup", "Arion", "Bloup"] } }).club.comptes).toEqual(["Bloup", "Arion"]);
    expect(() => valideLesReglages({ club: { comptes: ["a b"] } })).toThrow(/n'est pas un pseudo stat.ink/);
    expect(ecartAuxDefauts(valideLesReglages({ club: { comptes: ["Bloup"] } }))).toEqual({ club: { comptes: ["Bloup"] } });
  });
});

describe("partiesAffichees", () => {
  test("30 par defaut, et seulement ecrit s'il change", () => {
    expect(valideLesReglages({}).partiesAffichees).toBe(30);
    expect(ecartAuxDefauts(valideLesReglages({ partiesAffichees: 30 }))).toEqual({});
    expect(ecartAuxDefauts(valideLesReglages({ partiesAffichees: 10 }))).toEqual({ partiesAffichees: 10 });
  });

  test.each([4, 201, 12.5, "10", null])("refuse %s", (valeur) => {
    expect(() => valideLesReglages({ partiesAffichees: valeur })).toThrow(/"partiesAffichees" : entier de 5 a 200 attendu/);
  });
});

describe("navigateur", () => {
  test("vide par defaut : le navigateur du systeme", () => {
    expect(valideLesReglages({}).navigateur).toBe("");
  });

  test("garde le chemin, sans les espaces ni les guillemets d'un « Copier en tant que chemin »", () => {
    expect(valideLesReglages({ navigateur: ' "C:\\Program Files\\Mozilla Firefox\\firefox.exe" ' }).navigateur).toBe(
      "C:\\Program Files\\Mozilla Firefox\\firefox.exe",
    );
  });

  test("refuse ce qui n'est pas un texte", () => {
    expect(() => valideLesReglages({ navigateur: 3 })).toThrow(/"navigateur" : texte attendu/);
  });

  test("ne s'ecrit que s'il est renseigne", () => {
    expect(ecartAuxDefauts(valideLesReglages({ navigateur: "" }))).toEqual({});
    expect(ecartAuxDefauts(valideLesReglages({ navigateur: "/usr/bin/firefox" }))).toEqual({
      navigateur: "/usr/bin/firefox",
    });
  });
});
