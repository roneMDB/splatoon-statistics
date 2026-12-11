import { describe, expect, test } from "vitest";
import { calculeLesStatistiques, COEQUIPIER_MIN } from "../src/statistiques.ts";
import type { StatinkBattle, StatinkSalmon, StatinkTeamMember } from "../src/statink/types.ts";

function joueur(complement: Partial<StatinkTeamMember> = {}): StatinkTeamMember {
  return {
    me: false,
    name: "autre",
    number: "1",
    splashtag_title: null,
    rank_in_team: 1,
    weapon: { key: "52gal" },
    kill: 2,
    assist: 0,
    kill_or_assist: 2,
    death: 2,
    special: 0,
    inked: 500,
    disconnected: false,
    ...complement,
  };
}

let numero = 0;
/** Un match de 3 min, `minute` minutes apres une origine fixe. */
function match(minute: number, complement: Partial<StatinkBattle> = {}): StatinkBattle {
  numero += 1;
  const debut = 1_795_800_000 + minute * 60;
  return {
    id: `id-${numero}`,
    uuid: `u-${numero}`,
    url: `https://stat.ink/@Gloup/spl3/id-${numero}`,
    lobby: { key: "bankara_open" },
    rule: { key: "area" },
    stage: { key: "masaba" },
    result: "win",
    knockout: false,
    start_at: { time: debut, iso8601: "" },
    end_at: { time: debut + 180, iso8601: "" },
    weapon: { key: "nzap85" },
    kill: 4,
    assist: 2,
    death: 3,
    special: 5,
    inked: 1000,
    our_team_members: [joueur({ me: true, name: "moi", weapon: { key: "nzap85" }, kill: 4, death: 3, rank_in_team: 2 })],
    their_team_members: [joueur()],
    ...complement,
  };
}

describe("calculeLesStatistiques", () => {
  test("sans partie, tout est a zero", () => {
    const stats = calculeLesStatistiques([], []);
    expect(stats.global).toMatchObject({ parties: 0, victoires: 0, defaites: 0 });
    expect(stats.du).toBeUndefined();
    expect(stats.series).toEqual([]);
    expect(stats.salmon.jobs).toBe(0);
  });

  test("bilan global, par mode et par stage, traduits ; mes moyennes", () => {
    const stats = calculeLesStatistiques(
      [
        match(0),
        match(5, { result: "lose", kill: 0, death: 7 }),
        match(10, { rule: { key: "hoko" }, stage: { key: "kinmedai" } }),
      ],
      [],
    );
    expect(stats.global).toMatchObject({ parties: 3, victoires: 2, defaites: 1, moyennes: { kill: 2.7, death: 4.3 } });
    expect(stats.parMode.map((g) => [g.nom, g.parties, g.victoires])).toEqual([
      ["Défense de Zone", 2, 1],
      ["Mission Bazookarpe", 1, 1],
    ]);
    expect(stats.parStage[0]).toMatchObject({ nom: "Pont Esturgeon", parties: 2 });
    expect(stats.grille.cases.map((c) => c.cle)).toEqual(["area|masaba", "hoko|kinmedai"]);
    expect(stats.parArme[0]).toMatchObject({ cle: "nzap85", parties: 3 });
  });

  test("les series se coupent apres 30 minutes de pause ; la fatigue suit le rang dans la serie", () => {
    const matchs = [
      ...Array.from({ length: 7 }, (_, i) => match(i * 5, { result: i < 5 ? "win" : "lose" })),
      match(200),
    ];
    const stats = calculeLesStatistiques(matchs, [], () => 21);
    expect(stats.series.map((s) => s.parties)).toEqual([7, 1]);
    expect(stats.fatigue.parRang.map((g) => [g.nom, g.parties, g.victoires])).toEqual([
      ["Parties 1 à 5", 6, 6],
      ["Parties 6 à 10", 2, 0],
    ]);
    expect(stats.fatigue.parHeure).toMatchObject([{ cle: "21", nom: "21 h", parties: 8 }]);
    expect(stats.records.plusLongueSerieDeVictoires).toBe(5);
  });

  test("le bilan jour par jour suit le jour local, du plus ancien au plus recent", () => {
    // 1 440 minutes plus tard : le lendemain ; le jour est lu par la fonction injectee.
    const matchs = [match(1440, { result: "lose" }), match(0), match(10, { result: "lose" }), match(1450)];
    const jour = (secondes: number) => (secondes < 1_795_800_000 + 1440 * 60 ? "2026-11-28" : "2026-11-29");
    const stats = calculeLesStatistiques(matchs, [], () => 21, jour);
    expect(stats.parJour.map((g) => [g.cle, g.parties, g.victoires, g.defaites])).toEqual([
      ["2026-11-28", 2, 1, 1],
      ["2026-11-29", 2, 1, 1],
    ]);
  });

  test("armes adverses, place dans le lobby, KO, parties serrees", () => {
    const stats = calculeLesStatistiques(
      [
        match(0, { knockout: true, our_team_count: 100, their_team_count: 0 }),
        match(5, {
          result: "lose",
          our_team_count: 40,
          their_team_count: 45,
          their_team_members: [joueur({ weapon: { key: "liter4k" } }), joueur({ weapon: { key: "liter4k" } })],
        }),
      ],
      [],
    );
    expect(stats.armesAdverses.map((a) => [a.cle, a.parties, a.victoires])).toEqual([
      ["52gal", 1, 1],
      ["liter4k", 1, 0],
    ]);
    expect(stats.lobby.moi.kill).toBe(4);
    // Moi 4 et 4, les adversaires 2, 2 et 2.
    expect(stats.lobby.tous.kill).toBe(2.8);
    expect(stats.lobby.rangDansLEquipe).toBe(2);
    // 5 speciaux en 3 min a la racine ; dans les equipes, personne n'en a.
    expect(stats.global.specialParMinute).toBe(1.67);
    expect(stats.lobby.specialParMinute).toEqual({ moi: 0, tous: 0 });
    expect(stats.issues).toEqual({ victoiresParKo: 1, defaitesParKo: 0, dureeMoyenne: 180, serrees: { parties: 1, victoires: 0 } });
  });

  test("records, medailles traduites, rang et puissance X", () => {
    const stats = calculeLesStatistiques(
      [
        match(0, { kill: 12, medals: ["#1 Turf Inker", "#1 Turf Inker"], rank_before: { key: "s+", name: { en_US: "S+" } }, rank_before_s_plus: 5 }),
        match(5, { lobby: { key: "xmatch" }, x_power_after: 2034.56 }),
      ],
      [],
    );
    expect(stats.records.kill).toMatchObject({ valeur: 12, mode: "Défense de Zone" });
    expect(stats.records.medailles[0]?.nombre).toBe(2);
    expect(stats.rang).toMatchObject([{ rang: "S+5" }, { xPower: 2034.6, lobby: "Match X" }]);
  });

  test(`coequipiers : au moins ${COEQUIPIER_MIN} parties ensemble`, () => {
    const ami = joueur({ name: "Bloup", number: "2336" });
    const passant = joueur({ name: "passant", number: "9" });
    const moi = joueur({ me: true, name: "moi" });
    const stats = calculeLesStatistiques(
      [
        match(0, { our_team_members: [moi, ami, passant] }),
        match(5, { our_team_members: [moi, ami], result: "lose" }),
        match(10, { our_team_members: [moi, ami] }),
      ],
      [],
    );
    expect(stats.coequipiers).toEqual([{ nom: "Bloup #2336", parties: 3, victoires: 2, defaites: 1 }]);
  });

  test("Salmon Run : reussite, moyennes, par carte et par arme", () => {
    const job = (vagues: number, oeufs: number, cle = "dam"): StatinkSalmon => ({
      id: "x",
      uuid: `j-${vagues}-${oeufs}`,
      url: "",
      private: false,
      big_run: false,
      eggstra_work: false,
      stage: { key: cle, name: { en_US: "Spawning Grounds" } },
      danger_rate: 100,
      clear_waves: vagues,
      golden_eggs: 100,
      power_eggs: 1,
      players: [
        {
          me: true,
          name: "moi",
          number: "1",
          weapons: [{ key: "nzap85" }, { key: "nzap85" }, { key: "52gal" }],
          golden_eggs: oeufs,
          golden_assist: 0,
          power_eggs: 0,
          rescue: 2,
          rescued: 1,
          defeat_boss: 6,
          disconnected: false,
        },
      ],
      start_at: { time: 1, iso8601: "" },
      end_at: null,
    });
    const { salmon } = calculeLesStatistiques([], [job(3, 20), job(1, 10)]);
    expect(salmon).toMatchObject({ jobs: 2, reussis: 1, oeufs: 15, sauvetages: 2, secouru: 1, boss: 6 });
    expect(salmon.parStage).toEqual([{ cle: "dam", nom: "Spawning Grounds", jobs: 2, reussis: 1, vagues: 2, oeufs: 15 }]);
    expect(salmon.parArme.map((a) => [a.cle, a.jobs])).toEqual([
      ["52gal", 2],
      ["nzap85", 2],
    ]);
  });
});

describe("objectifsParSerie et bilanDesSessions", () => {
  test("par serie, la part des manches ou tous mes objectifs sont tenus", async () => {
    const { objectifsParSerie } = await import("../src/statistiques.ts");
    const lignes = objectifsParSerie(
      [
        match(0, { death: 3, special: 5 }),
        match(5, { death: 6, special: 5 }),
        match(10, { weapon: { key: "sans_objectif" } }),
        match(300, { death: 1, special: 4 }),
      ],
      { nzap85: { mortsMax: 5, speciauxMin: 4 } },
    );
    expect(lignes.map((l) => [l.jugees, l.tenues])).toEqual([
      [2, 1],
      [1, 1],
    ]);
  });

  test("bilan contre chaque equipe adverse nommee ; les ressentis, du plus recent", async () => {
    const { bilanDesSessions } = await import("../src/statistiques.ts");
    const session = (from: string, complement: object) => ({
      path: from,
      user: "Gloup",
      fetchedAt: from,
      window: { from, to: from },
      battleCount: 5,
      results: { win: 3, lose: 2, draw: 0 },
      ...complement,
    });
    const bilan = bilanDesSessions([
      session("2026-11-01T20:00:00Z", { nomEquipeAdverse: "Les Poulpes", ressenti: "bof" }),
      session("2026-11-08T20:00:00Z", { nomEquipeAdverse: "les poulpes " }),
      session("2026-11-15T20:00:00Z", { ressenti: "  " }),
      session("2026-11-20T20:00:00Z", { ressenti: "solide", name: "scrim", type: "scrim" }),
    ]);
    expect(bilan.equipesAdverses).toEqual([{ nom: "Les Poulpes", sessions: 2, victoires: 6, defaites: 4 }]);
    expect(bilan.ressentis.map((r) => r.ressenti)).toEqual(["solide", "bof"]);
  });
});
