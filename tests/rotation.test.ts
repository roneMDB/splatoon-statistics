import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { avecMonBilan, litLesHoraires, lisLesCreneaux } from "../src/rotation.ts";
import { calculeLesStatistiques } from "../src/statistiques.ts";
import type { StatinkBattle } from "../src/statink/types.ts";

const horaires = JSON.parse(readFileSync(new URL("./fixtures/rotation.json", import.meta.url), "utf8"));
const PENDANT = Date.parse("2026-11-28T17:00:00Z");

describe("rotation", () => {
  test("les creneaux en cours et suivants, traduits, stages en cles stat.ink", () => {
    const creneaux = lisLesCreneaux(horaires, PENDANT, 1);
    expect(creneaux.map((c) => c.lobby)).toEqual(["bankara_challenge", "bankara_open", "xmatch", "regular"]);
    expect(creneaux[0]).toMatchObject({
      regle: "hoko",
      regleNom: "Mission Bazookarpe",
      lobbyNom: "Match anarchie (série)",
      stages: [{ cle: "gonzui", nom: "Banlieue Balibot" }, { cle: expect.any(String) }],
    });
    expect(lisLesCreneaux(horaires, PENDANT).length).toBe(8);
    expect(lisLesCreneaux(horaires, Date.parse("2030-01-01"))).toEqual([]);
  });

  test("mon bilan sur chaque stage en jeu", () => {
    const match = {
      id: "a",
      uuid: "a",
      url: "",
      lobby: { key: "bankara_challenge" },
      rule: { key: "hoko" },
      stage: { key: "gonzui" },
      result: "win",
      knockout: false,
      start_at: { time: 1, iso8601: "" },
      end_at: null,
      our_team_members: [],
      their_team_members: [],
    } as StatinkBattle;
    const [serie] = avecMonBilan(lisLesCreneaux(horaires, PENDANT, 1), calculeLesStatistiques([match], []));
    expect(serie?.bilanDuMode).toEqual({ parties: 1, victoires: 1, defaites: 0 });
    expect(serie?.stages[0]?.bilan).toEqual({ parties: 1, victoires: 1, defaites: 0 });
    expect(serie?.stages[1]?.bilan).toBeUndefined();
  });

  test("la lecture envoie le nom de l'application et signale un statut d'erreur", async () => {
    const fetcher = vi.fn(async (_adresse: string, _options?: RequestInit) => new Response("{}", { status: 200 }));
    await litLesHoraires(fetcher as unknown as typeof fetch);
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ headers: { "user-agent": expect.stringContaining("splatoon-statistics") } });
    await expect(litLesHoraires((async () => new Response("", { status: 503 })) as unknown as typeof fetch)).rejects.toThrow("503");
  });
});
