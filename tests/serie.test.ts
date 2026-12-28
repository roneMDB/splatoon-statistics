import { describe, expect, test } from "vitest";
import { lisLesFacteurs, type FacteursDesArmes } from "../src/notePerf.ts";
import { resumeLaDerniereSerie } from "../src/serie.ts";
import { suiviDeLaNote } from "../src/statistiques.ts";
import type { StatinkBattle } from "../src/statink/types.ts";

const facteurs = lisLesFacteurs({ facteurs: { Quelconque: { k: 1, a: 1, m: 1, s: 1, e: 1 } } }) as FacteursDesArmes;
const MAINTENANT = Date.parse("2026-12-28T20:00:00Z");
const MIN = 60;

/** Un match fini il y a `minutes`, ou je fais `kill` eliminations contre 6 en face. */
function match(minutes: number, kill: number, result: "win" | "lose", complement: Record<string, unknown> = {}): StatinkBattle {
  const fin = MAINTENANT / 1000 - minutes * MIN;
  const membre = (me: boolean, k: number) => ({ me, name: "x", weapon: null, kill: k, assist: 2, death: 5, special: 3, inked: 900 });
  return {
    uuid: `m${minutes}`,
    url: "",
    result,
    rule: { key: "area" },
    stage: { key: "yagara" },
    lobby: { key: "xmatch" },
    kill,
    assist: 2,
    death: 5,
    special: 3,
    inked: 900,
    start_at: { time: fin - 4 * MIN, iso8601: "" },
    end_at: { time: fin, iso8601: "" },
    our_team_members: [membre(true, kill)],
    their_team_members: [membre(false, 6)],
    ...complement,
  } as unknown as StatinkBattle;
}

/** 20 parties ordinaires, la veille. */
const habitude = Array.from({ length: 20 }, (_, i) => match(24 * 60 + i * 6, 6, i % 2 === 0 ? "win" : "lose"));
/** Six parties, la derniere finie il y a `depuis` minutes. */
const serie = (kill: number, resultats: ("win" | "lose")[], depuis = 2, complement = {}) =>
  resultats.map((r, i) => match(depuis + (resultats.length - 1 - i) * 6, kill, r, complement));
const MAUVAISE = ["win", "win", "lose", "lose", "lose", "lose"] as ("win" | "lose")[];

describe("resumeLaDerniereSerie", () => {
  test("ne resume que la derniere serie, comparee aux jours d'avant", () => {
    const resume = resumeLaDerniereSerie([...serie(12, MAUVAISE, 40), ...habitude], facteurs, MAINTENANT);
    expect(resume).toMatchObject({
      terminee: true,
      global: { parties: 6, victoires: 2, defaites: 4 },
      habitude: { global: { parties: 20, victoires: 10 }, note: expect.closeTo(1) },
      meilleure: { mode: "Défense de Zone" },
    });
    expect(resume?.note).toBeGreaterThan(1);
  });

  test("sans facteurs : pas de note ; sans passe : pas d'habitude ; sans match : rien", () => {
    const resume = resumeLaDerniereSerie(serie(3, MAUVAISE), undefined, MAINTENANT);
    for (const cle of ["note", "meilleure", "moinsBonne", "habitude", "fatigue"]) expect(resume).not.toHaveProperty(cle);
    expect(resumeLaDerniereSerie([], facteurs, MAINTENANT)).toBeUndefined();
  });

  test("alerte quand la note baisse et que les defaites s'enchainent", () => {
    const { fatigue } = resumeLaDerniereSerie([...habitude, ...serie(1, MAUVAISE)], facteurs, MAINTENANT) ?? {};
    expect(fatigue).toMatchObject({ parties: 5, victoires: 1, defaites: 4, noteHabituelle: expect.closeTo(1) });
    expect(fatigue?.note).toBeLessThan(0.9);
  });

  test.each([
    ["note normale malgre les defaites", serie(6, MAUVAISE)],
    ["note basse, mais on gagne", serie(1, ["lose", "win", "win", "win", "lose", "lose"])],
    ["serie trop courte", serie(1, MAUVAISE.slice(1))],
    ["serie finie", serie(1, MAUVAISE, 31)],
    ["match prive", serie(1, MAUVAISE, 2, { lobby: { key: "private" } })],
  ])("pas d'alerte : %s", (_nom, parties) => {
    expect(resumeLaDerniereSerie([...habitude, ...parties], facteurs, MAINTENANT)?.fatigue).toBeUndefined();
  });

  test("pas d'alerte sans habitude connue", () => {
    expect(resumeLaDerniereSerie([...habitude.slice(1), ...serie(1, MAUVAISE)], facteurs, MAINTENANT)?.fatigue).toBeUndefined();
  });
});

describe("suiviDeLaNote", () => {
  test("une note par serie, de la plus ancienne a la plus recente, et par mode", () => {
    const suivi = suiviDeLaNote([...serie(1, MAUVAISE), ...habitude], facteurs);
    expect(suivi).toMatchObject({ parties: 26, parMode: [{ cle: "area", parties: 26 }] });
    expect(suivi?.parSerie.map((s) => s.parties)).toEqual([20, 6]);
    expect(suivi?.parSerie[0]?.note).toBeCloseTo(1);
    expect(suivi?.parSerie[1]?.note).toBeLessThan(0.9);
  });

  test("la tendance pese chaque serie par ses parties, a partir de la dixieme ; les series courtes sont omises", () => {
    // Une serie par jour : dix de 3 parties ordinaires, une mauvaise de 6, et une de 2 parties.
    const jour = (rang: number, nombre: number, kill: number) =>
      Array.from({ length: nombre }, (_, i) => match((20 - rang) * 24 * 60 - i * 6, kill, "win"));
    const parties = [...Array.from({ length: 10 }, (_, r) => jour(r, 3, 6)).flat(), ...jour(10, 6, 1), ...jour(11, 2, 1)];
    const series = suiviDeLaNote(parties, facteurs)?.parSerie ?? [];
    expect(series).toHaveLength(11);
    expect(series.slice(0, 9).every((s) => s.tendance === undefined)).toBe(true);
    expect(series[9]?.tendance).toBeCloseTo(1);
    expect(series[10]?.tendance).toBeCloseTo((9 * 3 * 1 + 6 * (series[10]?.note ?? 0)) / 33);
  });

  test("les parties sans mes statistiques ne comptent pas", () => {
    expect(suiviDeLaNote([match(1, 5, "win", { our_team_members: null })], facteurs)).toBeUndefined();
  });
});
