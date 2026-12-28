import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import {
  appliqueLesFiltres,
  bornesDe,
  creeLeGestionnaireDeStatistiques,
  DUREE_DU_CACHE_MS,
  estUnePeriode,
  lisLesFiltres,
} from "../../src/electron/statistiquesHandler.ts";
import { ouvreLHistorique } from "../../src/historique.ts";
import { lisLesFacteurs } from "../../src/notePerf.ts";
import type { SessionSummary } from "../../src/sessionList.ts";
import type { StatinkBattle, StatinkTeamMember, StatinkSalmon } from "../../src/statink/types.ts";

const MAINTENANT = Date.parse("2026-11-28T17:00:00Z");
const horaires = JSON.parse(readFileSync(new URL("../fixtures/rotation.json", import.meta.url), "utf8"));

function match(uuid: string, joursAvant: number, complement: Partial<StatinkBattle> = {}): StatinkBattle {
  const debut = MAINTENANT / 1000 - joursAvant * 86_400;
  return {
    id: uuid,
    uuid,
    url: "",
    lobby: { key: "bankara_challenge" },
    rule: { key: "hoko" },
    stage: { key: "gonzui" },
    result: "win",
    knockout: false,
    start_at: { time: debut, iso8601: "" },
    end_at: { time: debut + 200, iso8601: "" },
    our_team_members: [],
    their_team_members: [],
    ...complement,
  };
}

function session(type: string, joursAvant: number): SessionSummary {
  const debut = MAINTENANT - joursAvant * 86_400_000;
  return {
    path: `${type}.json`,
    user: "Gloup",
    type,
    fetchedAt: "",
    window: { from: new Date(debut - 60_000).toISOString(), to: new Date(debut + 3_600_000).toISOString() },
    battleCount: 1,
    results: { win: 1, lose: 0, draw: 0 },
  };
}

function cree(comptes: string[] = [], sessions: SessionSummary[] = []) {
  const base = ouvreLHistorique(":memory:");
  base.enregistreDeStatink([match("recent", 1), match("ancien", 40, { result: "lose" })]);
  const litLesHoraires = vi.fn(async () => horaires);
  const litLesDerniers = vi.fn(async (compte: string) => {
    if (compte === "Absent") throw new Error("stat.ink a renvoye 404");
    return [match(`${compte}-1`, 1, { weapon: { key: "nzap85" } })];
  });
  let maintenant = MAINTENANT;
  const g = creeLeGestionnaireDeStatistiques({
    base: () => base,
    sessions: async () => sessions,
    objectifsParArme: {},
    comptesDuClub: comptes,
    facteurs: async () => lisLesFacteurs({ facteurs: { Quelconque: { k: 1, a: 1, m: 1, s: 1, e: 1 } } }),
    litLesHoraires,
    litLesDerniers,
    horloge: () => maintenant,
  });
  return { g, base, litLesHoraires, litLesDerniers, avance: (ms: number) => (maintenant += ms) };
}

describe("gestionnaire de statistiques", () => {
  test("la periode borne les matchs pris en compte", async () => {
    const { g } = cree();
    expect((await g.ecran({ periode: "7" })).stats.global.parties).toBe(1);
    expect(await g.ecran({ periode: "tout" })).toMatchObject({ stats: { global: { parties: 2 } }, matchsGardes: 2 });
    expect((await g.ecran({ periode: "30" })).matchsGardes).toBe(2);
    expect(estUnePeriode("30")).toBe(true);
    expect(estUnePeriode("365")).toBe(false);
  });

  test("la note se lit sur sa propre periode, avec les autres filtres", async () => {
    const moi = { me: true, name: "x", weapon: null, kill: 5, assist: 1, death: 4, special: 2, inked: 900 } as unknown as StatinkTeamMember;
    const { g, base } = cree();
    base.enregistreDeStatink([
      match("note-recent", 2, { our_team_members: [moi] }),
      match("note-ancien", 60, { our_team_members: [moi] }),
    ]);
    expect((await g.note({ periode: "30" }))?.parties).toBe(1);
    expect((await g.note({ periode: "tout" }))?.parties).toBe(2);
    expect(await g.note({ periode: "tout", mode: "inconnu" })).toBeUndefined();
  });

  test("deux bornes choisies, ou ce jour depuis minuit", async () => {
    const { g } = cree();
    const jour = 86_400_000;
    expect((await g.ecran({ periode: { du: MAINTENANT - 41 * jour, au: MAINTENANT - 39 * jour } })).stats.global).toMatchObject({
      parties: 1,
      defaites: 1,
    });
    expect((await g.ecran({ periode: { du: MAINTENANT - 2 * jour, au: MAINTENANT } })).stats.global.parties).toBe(1);
    expect((await g.ecran({ periode: "jour" })).stats.global.parties).toBe(0);
    const minuit = new Date(MAINTENANT);
    minuit.setHours(0, 0, 0, 0);
    expect(bornesDe("jour", MAINTENANT)).toEqual({ depuis: minuit.getTime() / 1000 });
    expect(estUnePeriode("jour")).toBe(true);
    expect(estUnePeriode({ du: 2, au: 1 })).toBe(false);
    expect(estUnePeriode({ du: 1, au: Number.NaN })).toBe(false);
    expect(estUnePeriode({ du: 1, au: 2 })).toBe(true);
  });

  test("la rotation porte mon bilan, et n'est relue qu'apres le cache", async () => {
    const { g, litLesHoraires, avance } = cree();
    const [serie] = await g.rotation();
    expect(serie?.stages[0]).toMatchObject({ cle: "gonzui", bilan: { parties: 2, victoires: 1 } });
    await g.rotation();
    expect(litLesHoraires).toHaveBeenCalledTimes(1);
    avance(DUREE_DU_CACHE_MS);
    await g.rotation();
    expect(litLesHoraires).toHaveBeenCalledTimes(2);
  });

  test("les comptes du club, un echec n'empechant pas les autres", async () => {
    const { g, litLesDerniers } = cree(["Bloup", "Absent"]);
    const club = await g.duClub();
    expect(club[0]).toMatchObject({ compte: "Bloup", global: { parties: 1 }, modePrefere: "Mission Bazookarpe" });
    expect(club[1]).toMatchObject({ compte: "Absent", erreur: expect.stringContaining("404") });
    await g.duClub();
    expect(litLesDerniers).toHaveBeenCalledTimes(2);
    await g.duClub(true);
    expect(litLesDerniers).toHaveBeenCalledTimes(4);
  });

  test("une session retrouve ses matchs par uuid, sinon par sa fenetre", () => {
    const matchs = [match("garde", 1), match("voisin", 1, { lobby: { key: "bankara_open" } })];
    const intra = { ...session("intra", 1), matchs: ["garde"] };
    const filtre = (s: SessionSummary) =>
      appliqueLesFiltres(matchs, [], { periode: "tout", type: "session:intra" }, [s]).matchs.map((m) => m.uuid);
    expect(filtre(intra)).toEqual(["garde"]);
    expect(filtre(session("intra", 1))).toEqual(["garde", "voisin"]);
  });

  test("les filtres : type de partie, mode, stage, arme", async () => {
    const { g } = cree([], [session("scrim", 40)]);
    const ecran = await g.ecran({ periode: "tout", type: "session:scrim" });
    expect(ecran.stats.global).toMatchObject({ parties: 1, defaites: 1 });
    expect(ecran.choix.types).toEqual([
      { groupe: "En ligne", valeurs: [{ cle: "lobby:bankara_challenge", nom: "Match anarchie (série)", parties: 2 }] },
      { groupe: "Sessions enregistrées", valeurs: [{ cle: "session:scrim", nom: "Session scrim", parties: 1 }] },
    ]);
    expect(ecran.choix.modes).toEqual([{ cle: "hoko", nom: "Mission Bazookarpe", parties: 2 }]);
    expect((await g.ecran({ periode: "tout", type: "lobby:xmatch" })).stats.global.parties).toBe(0);
    expect((await g.ecran({ periode: "tout", mode: "hoko", stage: "gonzui" })).stats.global.parties).toBe(2);
    expect((await g.ecran({ periode: "tout", arme: "nzap85" })).stats.global.parties).toBe(0);
  });

  test("Salmon Run : a part, et ecarte des qu'un critere de match est pose", () => {
    const matchs = [match("a", 1), match("b", 2, { lobby: { key: "xmatch" } })];
    const jobs = [{} as StatinkSalmon];
    expect(appliqueLesFiltres(matchs, jobs, { periode: "tout" }, [])).toMatchObject({ matchs: { length: 2 }, jobs: { length: 1 } });
    expect(appliqueLesFiltres(matchs, jobs, { periode: "tout", type: "salmon" }, [])).toMatchObject({ matchs: [], jobs: { length: 1 } });
    const xmatch = appliqueLesFiltres(matchs, jobs, { periode: "tout", type: "lobby:xmatch" }, []);
    expect(xmatch.matchs.map((m) => m.uuid)).toEqual(["b"]);
    expect(xmatch.jobs).toEqual([]);
  });

  test("les filtres venus de la fenetre sont verifies", () => {
    expect(lisLesFiltres(undefined)).toEqual({ periode: "30" });
    expect(lisLesFiltres({ periode: "7", type: "lobby:xmatch", mode: "area", arme: 3 })).toEqual({
      periode: "7",
      type: "lobby:xmatch",
      mode: "area",
    });
    expect(lisLesFiltres({ periode: "365", type: "autre:x" })).toEqual({ periode: "30" });
    expect(lisLesFiltres({ type: "salmon", stage: "a b" })).toEqual({ periode: "30", type: "salmon" });
  });
});
