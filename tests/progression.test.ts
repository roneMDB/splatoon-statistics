import { describe, expect, test } from "vitest";
import { analyseSession } from "../src/report/analyse.ts";
import { construisLeCompteRendu } from "../src/report/index.ts";
import { sectionProgression } from "../src/report/sections/progression.ts";
import { precedenteDuMemeType, type SessionSummary } from "../src/sessionList.ts";
import type { SessionFile } from "../src/store.ts";
import type { StatinkBattle } from "../src/statink/types.ts";

function manche(death: number, result: "win" | "lose"): StatinkBattle {
  return {
    id: `id-${death}-${result}`,
    uuid: `u-${death}-${result}-${Math.random()}`,
    url: "",
    lobby: { key: "private" },
    rule: { key: "area" },
    stage: { key: "masaba" },
    result,
    knockout: false,
    start_at: { time: 1_795_800_000, iso8601: "" },
    end_at: { time: 1_795_800_300, iso8601: "" },
    our_team_members: [
      {
        me: true,
        name: "moi",
        number: "1",
        splashtag_title: null,
        rank_in_team: 1,
        weapon: { key: "nzap85" },
        kill: 4,
        assist: 1,
        kill_or_assist: 5,
        death,
        special: 3,
        inked: 900,
        disconnected: false,
      },
    ],
    their_team_members: [],
  };
}

function session(from: string, battles: StatinkBattle[]): SessionFile {
  return {
    user: "Gloup",
    type: "scrim",
    fetchedAt: from,
    window: { from, to: from },
    battles,
  } as unknown as SessionFile;
}

describe("section progression", () => {
  test("compare les moyennes par manche a la session precedente, et signale les morts", () => {
    const avant = session("2026-11-01T20:00:00Z", [manche(8, "lose"), manche(6, "win")]);
    const apres = session("2026-11-08T20:00:00Z", [manche(3, "win"), manche(3, "win")]);
    const lignes = sectionProgression(analyseSession(apres), { analyse: analyseSession(avant), debut: avant.window.from });
    const texte = lignes.join("\n");
    expect(texte).toContain("### 📈 Progression depuis le 01/11");
    expect(texte).toMatch(/Victoires\s+50 %\s+100 %/);
    expect(texte).toMatch(/Morts\s+7,0\s+3,0\s+↘/);
    expect(texte).toContain("**Moins de morts : 3,0 par manche, contre 7,0.**");
  });

  test("sans session precedente, la section se tait", () => {
    const seule = session("2026-11-08T20:00:00Z", [manche(3, "win")]);
    expect(construisLeCompteRendu(seule, { sections: ["progression"] })).not.toContain("Progression");
  });

  test("la precedente est la plus recente du meme type, avant celle-ci", () => {
    const resume = (path: string, from: string, type?: string): SessionSummary => ({
      path,
      user: "Gloup",
      ...(type !== undefined ? { type: type as SessionSummary["type"] } : {}),
      fetchedAt: from,
      window: { from, to: from },
      battleCount: 1,
      results: { win: 1, lose: 0, draw: 0 },
    });
    const sessions = [
      resume("d", "2026-11-20T20:00:00Z", "scrim"),
      resume("c", "2026-11-15T20:00:00Z", "scrim"),
      resume("b", "2026-11-10T20:00:00Z", "intra"),
      resume("a", "2026-11-05T20:00:00Z", "scrim"),
    ];
    expect(precedenteDuMemeType(sessions, "d")?.path).toBe("c");
    expect(precedenteDuMemeType(sessions, "c")?.path).toBe("a");
    expect(precedenteDuMemeType(sessions, "a")).toBeUndefined();
    expect(precedenteDuMemeType([resume("x", "2026-11-05T20:00:00Z")], "x")).toBeUndefined();
  });
});
