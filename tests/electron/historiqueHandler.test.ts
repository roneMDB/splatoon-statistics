import { describe, expect, test, vi } from "vitest";
import { creeLeGestionnaireDHistorique, INTERVALLE_DE_SYNCHRO_MS } from "../../src/electron/historiqueHandler.ts";
import { ouvreLHistorique } from "../../src/historique.ts";
import type { StatinkBattle } from "../../src/statink/types.ts";

const ID = "70be16aa-629d-47bd-973b-fc4fe45beacb";
const URL_A = `https://stat.ink/@Gloup/spl3/${ID}`;

function match(uuid: string, id = ID): StatinkBattle {
  return {
    id,
    uuid,
    url: `https://stat.ink/@Gloup/spl3/${id}`,
    lobby: { key: "private" },
    rule: { key: "area" },
    stage: { key: "masaba" },
    result: "win",
    knockout: false,
    start_at: { time: 1_000, iso8601: "" },
    end_at: { time: 1_200, iso8601: "" },
    our_team_members: [],
    their_team_members: [],
  };
}

function gestionnaire(options: { utilisateur?: string } = {}) {
  let maintenant = 1_000_000;
  const litLesDerniers = vi.fn(async (_compte: string, _page: number) => [match("u-1")]);
  const litLeMatch = vi.fn(async (id: string) => match("u-1", id));
  const onChange = vi.fn();
  const ouvre = vi.fn(() => ouvreLHistorique(":memory:"));
  const signale = vi.fn();
  const g = creeLeGestionnaireDHistorique({
    ouvre,
    utilisateur: () => options.utilisateur ?? "Gloup",
    litUnePage: litLesDerniers,
    litLeMatch,
    onChange,
    signale,
    horloge: () => maintenant,
  });
  return { g, litLesDerniers, litLeMatch, onChange, ouvre, signale, avance: (ms: number) => (maintenant += ms) };
}

describe("gestionnaire d'historique", () => {
  test("la base n'est ouverte qu'au premier besoin, une seule fois", () => {
    const { g, ouvre } = gestionnaire();
    expect(ouvre).not.toHaveBeenCalled();
    g.liste(10);
    g.liste(10);
    expect(ouvre).toHaveBeenCalledTimes(1);
  });

  test("la relecture de stat.ink remplit la liste, puis s'espace", async () => {
    const { g, litLesDerniers, avance } = gestionnaire();
    await g.synchronise();
    expect(litLesDerniers).toHaveBeenCalledWith("Gloup", 1);
    expect(g.liste(10)).toMatchObject({ total: 1, parties: [{ id: "u-1", source: "statink" }], synchro: { enCours: false } });
    expect(g.liste(10).synchro.derniere).toBeDefined();

    await g.synchronise();
    expect(litLesDerniers).toHaveBeenCalledTimes(1);
    await g.synchronise(true);
    expect(litLesDerniers).toHaveBeenCalledTimes(2);
    avance(INTERVALLE_DE_SYNCHRO_MS);
    await g.synchronise();
    expect(litLesDerniers).toHaveBeenCalledTimes(3);
  });

  test("une relecture ratee le dit, et garde la date de la derniere reussie", async () => {
    const { g, litLesDerniers } = gestionnaire();
    await g.synchronise();
    const derniere = g.liste(1).synchro.derniere;
    litLesDerniers.mockRejectedValueOnce(new Error("statut HTTP 503"));
    await g.synchronise(true);
    expect(g.liste(1).synchro).toEqual({ enCours: false, derniere, erreur: "statut HTTP 503" });
  });

  test("sans compte stat.ink, rien n'est relu", async () => {
    const { g, litLesDerniers } = gestionnaire({ utilisateur: " " });
    await g.synchronise(true);
    expect(litLesDerniers).not.toHaveBeenCalled();
  });

  test("un envoi abouti de la veille est enregistre, puis son match lu et garde", async () => {
    const { g, litLeMatch } = gestionnaire();
    g.surPartie({ nature: "battle", id: "u-1", statut: "envoi" });
    expect(litLeMatch).not.toHaveBeenCalled();
    g.surPartie({ nature: "battle", id: "u-1", statut: "envoyee", url: URL_A });
    expect(litLeMatch).toHaveBeenCalledWith(ID);
    await vi.waitFor(() => expect(g.liste(1).parties[0]?.stage).toBe("Pont Esturgeon"));
    // Le depliage le prend dans la base, sans reseau.
    expect((await g.match(URL_A)).uuid).toBe("u-1");
    expect(litLeMatch).toHaveBeenCalledTimes(1);
  });

  test("deux lectures du meme match n'en font qu'une ; une adresse etrangere est refusee", async () => {
    const { g, litLeMatch } = gestionnaire();
    const [a, b] = await Promise.all([g.match(URL_A), g.match(URL_A)]);
    expect(a).toBe(b);
    expect(litLeMatch).toHaveBeenCalledTimes(1);
    await expect(g.match("https://example.com/")).rejects.toThrow("pas celle d'un match");
  });

  test("la recuperation complete lit les pages jusqu'a la premiere sans match nouveau, puis les Salmon Run", async () => {
    const pages: Record<number, StatinkBattle[]> = {
      1: [match("u-1"), match("u-2")],
      2: [match("u-3")],
      3: [match("u-3")],
    };
    const litUnePage = vi.fn(async (_compte: string, page: number) => pages[page] ?? []);
    const litLesJobs = vi.fn(async () => []);
    const pause = vi.fn(async () => {});
    const etapes: unknown[] = [];
    const g = creeLeGestionnaireDHistorique({
      ouvre: () => ouvreLHistorique(":memory:"),
      utilisateur: () => "Gloup",
      litUnePage,
      litLesJobs,
      litLeMatch: vi.fn(),
      onChange: () => etapes.push(g.liste(1).synchro.import),
      pause,
    });
    await g.importeTout();
    expect(litUnePage.mock.calls.map(([, page]) => page)).toEqual([1, 2, 3]);
    expect(pause).toHaveBeenCalledTimes(2);
    expect(litLesJobs).toHaveBeenCalledWith("Gloup");
    expect(etapes).toContainEqual({ page: 2, matchs: 3 });
    expect(g.liste(10)).toMatchObject({ total: 3, synchro: { enCours: false, importFini: { matchs: 3, jobs: 0 } } });
  });

  test("une recuperation complete interrompue garde ce qui a ete lu et le dit", async () => {
    const litUnePage = vi.fn(async (_compte: string, page: number) => {
      if (page === 2) throw new Error("statut HTTP 503");
      return [match("u-1")];
    });
    const g = creeLeGestionnaireDHistorique({
      ouvre: () => ouvreLHistorique(":memory:"),
      utilisateur: () => "Gloup",
      litUnePage,
      litLeMatch: vi.fn(),
      onChange: () => {},
      pause: async () => {},
    });
    await g.importeTout();
    expect(g.liste(10).total).toBe(1);
    expect(g.liste(10).synchro.erreur).toContain("après 1 matchs");
  });

  test("une base qui refuse l'ecriture ne fait pas tomber la veille", () => {
    const { g, signale, ouvre } = gestionnaire();
    ouvre.mockImplementationOnce(() => {
      throw new Error("disque plein");
    });
    expect(() => g.surPartie({ nature: "battle", id: "u-1", statut: "envoi" })).not.toThrow();
    expect(signale).toHaveBeenCalledWith(expect.stringContaining("disque plein"));
  });
});
