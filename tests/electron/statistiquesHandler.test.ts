import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { bornesDe, creeLeGestionnaireDeStatistiques, DUREE_DU_CACHE_MS, estUnePeriode } from "../../src/electron/statistiquesHandler.ts";
import { ouvreLHistorique } from "../../src/historique.ts";
import type { StatinkBattle } from "../../src/statink/types.ts";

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

function cree(comptes: string[] = []) {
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
    sessions: async () => [],
    objectifsParArme: {},
    comptesDuClub: comptes,
    litLesHoraires,
    litLesDerniers,
    horloge: () => maintenant,
  });
  return { g, litLesHoraires, litLesDerniers, avance: (ms: number) => (maintenant += ms) };
}

describe("gestionnaire de statistiques", () => {
  test("la periode borne les matchs pris en compte", async () => {
    const { g } = cree();
    expect((await g.ecran("7")).stats.global.parties).toBe(1);
    expect(await g.ecran("tout")).toMatchObject({ stats: { global: { parties: 2 } }, matchsGardes: 2 });
    expect((await g.ecran("30")).matchsGardes).toBe(2);
    expect(estUnePeriode("30")).toBe(true);
    expect(estUnePeriode("365")).toBe(false);
  });

  test("deux bornes choisies, ou ce jour depuis minuit", async () => {
    const { g } = cree();
    const jour = 86_400_000;
    expect((await g.ecran({ du: MAINTENANT - 41 * jour, au: MAINTENANT - 39 * jour })).stats.global).toMatchObject({
      parties: 1,
      defaites: 1,
    });
    expect((await g.ecran({ du: MAINTENANT - 2 * jour, au: MAINTENANT })).stats.global.parties).toBe(1);
    expect((await g.ecran("jour")).stats.global.parties).toBe(0);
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
});
