import { describe, expect, test } from "vitest";
import { bilanDesMaps, pointsATravailler } from "../src/bilanDesMaps.ts";
import type { StatinkBattle } from "../src/statink/types.ts";

let numero = 0;
const match = (complement: Partial<StatinkBattle> = {}): StatinkBattle => {
  numero += 1;
  return {
    id: `id-${numero}`,
    uuid: `u-${numero}`,
    url: `https://stat.ink/@Bloup/spl3/id-${numero}`,
    lobby: { key: "xmatch" },
    rule: { key: "area" },
    stage: { key: "masaba" },
    result: "win",
    start_at: { time: 1_795_800_000 + numero * 600, iso8601: "" },
    end_at: null,
    weapon: { key: "nzap85" },
    kill: 6,
    assist: 2,
    death: 4,
    special: 4,
    inked: 1000,
    our_team_members: [],
    their_team_members: [],
    ...complement,
  } as unknown as StatinkBattle;
};
const fois = (nombre: number, complement: Partial<StatinkBattle> = {}) =>
  Array.from({ length: nombre }, () => match(complement));

describe("bilanDesMaps", () => {
  test("compte par map, puis par mode, et garde les parties les plus recentes", () => {
    const bilans = bilanDesMaps([
      ...fois(3),
      ...fois(4, { result: "lose", rule: { key: "hoko" } } as Partial<StatinkBattle>),
      ...fois(1, { stage: { key: "zatou" } } as Partial<StatinkBattle>),
    ]);
    expect(Object.keys(bilans).sort()).toEqual(["masaba", "zatou"]);
    expect(bilans["masaba"]).toMatchObject({ parties: 7, victoires: 3, defaites: 4 });
    expect(bilans["masaba"]?.parMode.map((m) => [m.cle, m.parties])).toEqual([["hoko", 4], ["area", 3]]);
    expect(bilans["masaba"]?.dernieres).toHaveLength(5);
    expect(bilans["masaba"]?.dernieres[0]).toMatchObject({ mode: "Mission Bazookarpe", resultat: "Défaite", kam: "6/2/4" });
  });

  test("separe les matchs prives des parties en ligne", () => {
    const matchs = [...fois(2), ...fois(3, { lobby: { key: "private" } } as Partial<StatinkBattle>)];
    expect(bilanDesMaps(matchs, "prive")["masaba"]?.parties).toBe(3);
    expect(bilanDesMaps(matchs, "ligne")["masaba"]?.parties).toBe(2);
    expect(bilanDesMaps(matchs)["masaba"]?.parties).toBe(5);
  });

  test("la meilleure arme doit avoir ete assez jouee", () => {
    const bilans = bilanDesMaps([
      ...fois(1, { weapon: { key: "52gal" }, result: "lose" } as Partial<StatinkBattle>),
      ...fois(3),
      ...fois(2, { result: "lose" }),
    ]);
    expect(bilans["masaba"]?.meilleureArme).toMatchObject({ cle: "nzap85", parties: 5 });
    expect(bilanDesMaps(fois(2))["masaba"]).not.toHaveProperty("meilleureArme");
  });

  test("une arme qui fait moins bien que l'ensemble n'est pas la meilleure", () => {
    const bilans = bilanDesMaps([
      ...fois(5, { result: "lose" }),
      ...fois(4, { weapon: { key: "52gal" } } as Partial<StatinkBattle>),
    ]);
    expect(bilans["masaba"]).not.toHaveProperty("meilleureArme");
  });
});

describe("pointsATravailler", () => {
  const groupe = (complement: object) => ({
    cle: "area", nom: "Défense de Zone", parties: 10, victoires: 5, defaites: 5,
    moyennes: { kill: 6, assist: 2, death: 4, special: 4, inked: 1000 },
    ...complement,
  });

  test("rien ne ressort quand la map ressemble aux autres", () => {
    expect(pointsATravailler(groupe({}), groupe({}))).toEqual([]);
  });

  test("peu de parties : on le dit, sans rien conclure", () => {
    expect(pointsATravailler(groupe({ parties: 2, victoires: 0, defaites: 2 }), groupe({}))).toEqual([
      "Seulement 2 parties : à jouer pour prendre des repères.",
    ]);
  });

  test("signale victoires, morts, speciaux et eliminations en retrait", () => {
    const faible = groupe({
      victoires: 3, defaites: 7,
      moyennes: { kill: 4, assist: 1, death: 6, special: 2.5, inked: 900 },
    });
    const points = pointsATravailler(faible, groupe({}));
    expect(points).toHaveLength(4);
    expect(points[0]).toContain("30 %");
    expect(points[2]).toContain("2,5");
  });
});
