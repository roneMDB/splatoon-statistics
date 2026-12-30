import { describe, expect, test } from "vitest";
import {
  LEANNY,
  nettoieLeSvgSplatNet,
  nomDeGyml,
  nomDImageDeStage,
  numeroNintendo,
  planDesPlans,
  planDeTelechargement,
} from "../../scripts/correspondancesPictos.ts";

describe("numeroNintendo", () => {
  test("prend l'alias numerique parmi les autres", () => {
    expect(numeroNintendo(["61", "n_zap_89"])).toBe(61);
    expect(numeroNintendo(["bridge", "hammerhead_bridge", "10"])).toBe(10);
  });

  test("sans alias numerique, rien", () => {
    expect(numeroNintendo(["n_zap_89"])).toBeUndefined();
  });
});

describe("nomDeGyml", () => {
  test("extrait le nom interne d'un chemin gyml", () => {
    expect(nomDeGyml("Work/Gyml/Bomb_Robot.spl__WeaponInfoSub.gyml")).toBe("Bomb_Robot");
    expect(nomDeGyml("Work/Gyml/SpFirework.spl__WeaponInfoSpecial.gyml")).toBe("SpFirework");
  });

  test("un chemin absent ou mal forme ne donne rien", () => {
    expect(nomDeGyml(undefined)).toBeUndefined();
    expect(nomDeGyml("")).toBeUndefined();
  });
});

test("nomDImageDeStage retire la version de la scene", () => {
  expect(nomDImageDeStage("Vss_Kaisou04")).toBe("Vss_Kaisou");
  expect(nomDImageDeStage("Vss_Yagara")).toBe("Vss_Yagara");
});

describe("planDeTelechargement", () => {
  const armesMush = [
    {
      Id: 61,
      __RowId: "Shooter_QuickMiddle_01",
      SubWeapon: "Work/Gyml/Bomb_Robot.spl__WeaponInfoSub.gyml",
      SpecialWeapon: "Work/Gyml/SpFirework.spl__WeaponInfoSpecial.gyml",
    },
  ];
  const scenesMush = [{ Id: 10, __RowId: "Vss_Kaisou04" }];
  const nzap = {
    key: "nzap89",
    aliases: ["61", "n_zap_89"],
    sub: { key: "robotbomb" },
    special: { key: "decoy" },
  };

  test("relie arme, sous-arme, speciale et stage a leurs fichiers, nommes par cle stat.ink", () => {
    const plan = planDeTelechargement({
      armes: [nzap],
      stages: [{ key: "masaba", aliases: ["bridge", "10"] }],
      armesMush,
      scenesMush,
      existe: () => true,
    });

    expect(plan.manquants).toEqual([]);
    expect(plan.telechargements).toEqual(
      expect.arrayContaining([
        { source: `${LEANNY}/images/weapon_flat/Path_Wst_Shooter_QuickMiddle_01.png`, cible: "armes/nzap89.png" },
        { source: `${LEANNY}/images/subspe/Wsb_Bomb_Robot00.png`, cible: "sous/robotbomb.png" },
        { source: `${LEANNY}/images/subspe/Wsp_SpFirework00.png`, cible: "speciales/decoy.png" },
        { source: `${LEANNY}/images/stage/Vss_Kaisou.png`, cible: "stages/masaba.png" },
        { source: `${LEANNY}/images/stageL/Vss_Kaisou.png`, cible: "paysages/masaba.png" },
      ]),
    );
  });

  test("un stage a deux numeros est trouve par celui que le jeu connait", () => {
    const plan = planDeTelechargement({
      armes: [],
      stages: [{ key: "grand_arena", aliases: ["107", "25"] }],
      armesMush: [],
      scenesMush: [{ Id: 25, __RowId: "Vss_Manbou00" }],
      existe: () => true,
    });
    expect(plan.manquants).toEqual([]);
    expect(plan.telechargements.map((t) => t.cible)).toContain("stages/grand_arena.png");
  });

  test("couvre les regles, les lobbies, la tricolore, les medailles et les polices", () => {
    const cibles = planDeTelechargement({
      armes: [],
      stages: [],
      armesMush: [],
      scenesMush: [],
      existe: () => true,
    }).telechargements.map((telechargement) => telechargement.cible);

    for (const cible of [
      "regles/nawabari.svg",
      "regles/area.svg",
      "regles/yagura.svg",
      "regles/hoko.svg",
      "regles/asari.svg",
      "regles/tricolor.png",
      "lobbies/private.svg",
      "lobbies/xmatch.svg",
      "lobbies/bankara_open.svg",
      "medailles/or.png",
      "medailles/argent.png",
      "polices/titre.woff2",
      "polices/texte.woff2",
    ]) {
      expect(cibles).toContain(cible);
    }
  });

  test("une sous-arme partagee par deux armes n'est telechargee qu'une fois", () => {
    const plan = planDeTelechargement({
      armes: [nzap, { ...nzap, key: "nzap89_deco" }],
      stages: [],
      armesMush,
      scenesMush,
      existe: () => true,
    });
    const sous = plan.telechargements.filter((t) => t.cible === "sous/robotbomb.png");
    expect(sous).toHaveLength(1);
  });

  test("une arme inconnue du jeu ou une image absente du depot est signalee, pas telechargee", () => {
    const plan = planDeTelechargement({
      armes: [nzap, { key: "nouvelle", aliases: ["9999"] }],
      stages: [{ key: "masaba", aliases: ["10"] }],
      armesMush,
      scenesMush,
      existe: (chemin) => !chemin.includes("Vss_"),
    });

    expect(plan.manquants).toEqual(["arme nouvelle", "stage masaba", "paysage masaba"]);
    expect(plan.telechargements.some((t) => t.cible.startsWith("stages/"))).toBe(false);
  });
});

describe("planDesPlans", () => {
  const fichier = (name: string, timestamp = "2023-01-01T00:00:00Z") => ({ name, url: `https://x/${name}`, timestamp });
  const umami = { key: "nampla", aliases: ["5"], name: { en_US: "Um'ami Ruins" } };

  test("garde la version du jeu la plus recente, malgre les variantes d'orthographe", () => {
    const { telechargements } = planDesPlans(
      [umami],
      [
        fichier("S3_Map_Umami_Ruins_Splat_Zones_8.0.jpg"),
        fichier("S3_Map_Umami_Ruins_Splat_Zones_10.0.png"),
        fichier("S3_Map_Um'ami_Ruins_Splat_Zones.jpg", "2026-01-01T00:00:00Z"),
      ],
    );
    expect(telechargements).toEqual([
      { source: "https://x/S3_Map_Umami_Ruins_Splat_Zones_10.0.png", cible: "plans/nampla_area.png" },
    ]);
  });

  test("ignore la tricolore, les variantes et les stages inconnus, et signale les plans absents", () => {
    const { telechargements, manquants } = planDesPlans(
      [umami],
      [
        fichier("S3_Map_Umami_Ruins_Tricolor_Turf_War.jpg"),
        fichier("S3_Map_Umami_Ruins_Turf_War_5.1_dropped.jpg"),
        fichier("S3_Map_Ailleurs_Turf_War.jpg"),
      ],
    );
    expect(telechargements).toEqual([]);
    expect(manquants).toHaveLength(5);
    expect(manquants).toContain("plan nampla nawabari");
  });
});

describe("nettoieLeSvgSplatNet", () => {
  const gabarit =
    '<svg width="24" viewBox="0 0 35 18" fill="none" xmlns="http://www.w3.org/2000/svg"\n' +
    '\trole="img" aria-label="Splatted by You" class="relative top-0">\n' +
    '\t<path d="M1 2z" fill="#fff"></path>\n' +
    '\t<path d="M3 4z" fill="{% splatNetCssColor color %}"></path>\n</svg>';

  test("remplit la couleur et retire les attributs de la page d'origine", () => {
    expect(nettoieLeSvgSplatNet(gabarit, "#eaff3d")).toBe(
      '<svg viewBox="0 0 35 18" fill="none" xmlns="http://www.w3.org/2000/svg"> ' +
        '<path d="M1 2z" fill="#fff"></path> <path d="M3 4z" fill="#eaff3d"></path> </svg>',
    );
  });

  test("refuse un gabarit qu'il ne sait pas remplir", () => {
    expect(() => nettoieLeSvgSplatNet(gabarit.replace("splatNetCssColor color", "autre"), "#eaff3d")).toThrow();
    expect(() => nettoieLeSvgSplatNet(gabarit, "red;}")).toThrow();
  });
});
