import { describe, expect, test } from "vitest";
import { derniereSerie, jobReussi, ouvreLHistorique, type PartieDeLHistorique } from "../src/historique.ts";
import type { StatinkBattle, StatinkSalmon } from "../src/statink/types.ts";
import type { PartieDuPilote } from "../src/veille.ts";

const URL_A = "https://stat.ink/@Gloup/spl3/70be16aa-629d-47bd-973b-fc4fe45beacb";

/** Ce que le pilote annonce d'un match, en secondes depuis l'epoque. */
const DU_PILOTE: PartieDuPilote = {
  nature: "battle",
  statut: "envoi",
  id: "32facc06-8aea-5090-ab5c-a9a58cd0199d",
  debut: 1_795_811_514,
  fin: 1_795_811_700,
  regle: "area",
  lobby: "bankara_open",
  stage: "10",
  resultat: "win",
  ko: false,
};

/** Le meme match, tel que stat.ink le rend. */
function deStatink(complement: Partial<StatinkBattle> = {}): StatinkBattle {
  return {
    id: "70be16aa-629d-47bd-973b-fc4fe45beacb",
    uuid: "32facc06-8aea-5090-ab5c-a9a58cd0199d",
    url: URL_A,
    lobby: { key: "bankara_open" },
    rule: { key: "area", name: { en_US: "Splat Zones" } },
    stage: { key: "masaba", name: { en_US: "Hammerhead Bridge" } },
    result: "win",
    knockout: false,
    start_at: { time: 1_795_811_514, iso8601: "2026-11-27T20:31:54+00:00" },
    end_at: { time: 1_795_811_700, iso8601: "2026-11-27T20:35:00+00:00" },
    our_team_members: [],
    their_team_members: [],
    ...complement,
  };
}

const ouvre = () => ouvreLHistorique(":memory:", () => 1_795_900_000_000);

describe("historique", () => {
  test("une partie de la veille : l'annonce, puis l'issue, sur la meme ligne, traduite", () => {
    const historique = ouvre();
    expect(historique.enregistreDeLaVeille(DU_PILOTE)).toBe(true);
    expect(historique.enregistreDeLaVeille({ nature: "battle", id: DU_PILOTE.id, statut: "envoyee", url: URL_A })).toBe(true);
    expect(historique.liste(10)).toMatchObject({
      total: 1,
      parties: [
        {
          nature: "battle",
          id: DU_PILOTE.id,
          debut: "2026-11-27T20:31:54.000Z",
          fin: "2026-11-27T20:35:00.000Z",
          stage: "Pont Esturgeon",
          regle: "Défense de Zone",
          resultat: "Victory",
          ko: false,
          statut: "envoyee",
          url: URL_A,
          source: "veille",
        },
      ],
    });
  });

  test("sans identifiant, rien n'est garde", () => {
    const historique = ouvre();
    expect(historique.enregistreDeLaVeille({ nature: "battle", statut: "envoi" })).toBe(false);
    expect(historique.liste(10).total).toBe(0);
  });

  test("une annonce ne fait pas reculer une partie envoyee ; le message d'un echec part avec lui", () => {
    const historique = ouvre();
    historique.enregistreDeLaVeille({ ...DU_PILOTE, statut: "echec", message: "invalid" });
    expect(historique.liste(1).parties[0]).toMatchObject({ statut: "echec", message: "invalid" });
    historique.enregistreDeLaVeille({ nature: "battle", id: DU_PILOTE.id, statut: "envoyee", url: URL_A });
    historique.enregistreDeLaVeille({ nature: "battle", id: DU_PILOTE.id, statut: "envoi" });
    const partie = historique.liste(1).parties[0];
    expect(partie?.statut).toBe("envoyee");
    expect(partie?.message).toBeUndefined();
  });

  test("stat.ink complete la partie de la veille et garde le match complet", () => {
    const historique = ouvre();
    historique.enregistreDeLaVeille({ ...DU_PILOTE, statut: "echec", message: "timeout" });
    historique.enregistreDeStatink([deStatink()]);
    expect(historique.liste(10)).toMatchObject({
      total: 1,
      parties: [{ statut: "envoyee", url: URL_A, stage: "Pont Esturgeon", source: "veille" }],
    });
    expect(historique.liste(1).parties[0]?.message).toBeUndefined();
    expect(historique.match(URL_A)?.uuid).toBe(DU_PILOTE.id);
  });

  test("« deja » reste « deja » ; un match du cron arrive par stat.ink seul", () => {
    const historique = ouvre();
    historique.enregistreDeLaVeille({ ...DU_PILOTE, statut: "deja", url: URL_A });
    historique.enregistreDeStatink([
      deStatink(),
      deStatink({
        id: "6bc680f8-42f6-4e9d-a404-d997ca2b163e",
        uuid: "u-cron",
        url: "https://stat.ink/@Gloup/spl3/6bc680f8-42f6-4e9d-a404-d997ca2b163e",
        rule: { key: "nouvelle_regle", name: { en_US: "New Rule" } },
        result: "lose",
        knockout: true,
        start_at: { time: 1_795_812_000, iso8601: "" },
        end_at: null,
      }),
    ]);
    const { parties } = historique.liste(10);
    expect(parties.map((partie) => [partie.id, partie.statut, partie.source])).toEqual([
      ["u-cron", "envoyee", "statink"],
      [DU_PILOTE.id, "deja", "veille"],
    ]);
    // Une regle inconnue de la traduction garde son nom anglais.
    expect(parties[0]).toMatchObject({ regle: "New Rule", resultat: "Defeat", ko: true });
    expect(parties[0]?.fin).toBeUndefined();
  });

  test("les plus recentes d'abord, bornees ; un Salmon Run n'a ni regle ni stage", () => {
    const historique = ouvre();
    for (let i = 0; i < 5; i++) {
      historique.enregistreDeLaVeille({ ...DU_PILOTE, id: `u-${i}`, debut: 1_000 + i, statut: "envoyee" });
    }
    historique.enregistreDeLaVeille({ nature: "job", id: "j-1", debut: 2_000, stage: "7", resultat: "clear", statut: "envoyee" });
    const page = historique.liste(3);
    expect(page.total).toBe(6);
    expect(page.parties.map((partie) => partie.id)).toEqual(["j-1", "u-4", "u-3"]);
    expect(page.parties[0]).toEqual({ nature: "job", id: "j-1", debut: "1970-01-01T00:33:20.000Z", resultat: "Clear", statut: "envoyee", source: "veille" });
  });

  test("le match d'une page jamais lue, ou d'une adresse etrangere, est absent", () => {
    const historique = ouvre();
    historique.enregistreDeLaVeille({ ...DU_PILOTE, statut: "envoyee", url: URL_A });
    expect(historique.match(URL_A)).toBeUndefined();
    expect(historique.match("https://example.com/")).toBeUndefined();
  });

  test("la serie est entiere meme si la liste est bornee", () => {
    const historique = ouvre();
    // Trois parties a 10 min d'ecart, puis une veille de deux heures avant.
    for (const [i, debut] of [0, 600, 1200, 1800].entries()) {
      historique.enregistreDeLaVeille({ ...DU_PILOTE, id: `u-${i}`, debut: 10_000 + debut + (i === 0 ? -7200 : 0), fin: undefined, statut: "envoyee" });
    }
    const page = historique.liste(1);
    expect(page.parties).toHaveLength(1);
    expect(page.serie.map((partie) => partie.id)).toEqual(["u-3", "u-2", "u-1"]);
  });
});

describe("historique : chiffres, filtres, Salmon Run", () => {
  function job(complement: Partial<StatinkSalmon> = {}): StatinkSalmon {
    return {
      id: "7b21d499-7a65-49d2-8fa2-ed4a61e0f705",
      uuid: "j-1",
      url: "https://stat.ink/@Gloup/salmon3/7b21d499-7a65-49d2-8fa2-ed4a61e0f705",
      private: false,
      big_run: false,
      eggstra_work: false,
      stage: { key: "dam", name: { en_US: "Spawning Grounds" } },
      danger_rate: 100,
      clear_waves: 3,
      golden_eggs: 120,
      power_eggs: 4000,
      players: [
        { me: false, name: "x", number: "1", weapons: [], golden_eggs: 9, golden_assist: 0, power_eggs: 1, rescue: 0, rescued: 0, defeat_boss: 0, disconnected: false },
        { me: true, name: "moi", number: "2", weapons: [], golden_eggs: 31, golden_assist: 0, power_eggs: 1, rescue: 0, rescued: 0, defeat_boss: 0, disconnected: false },
      ],
      start_at: { time: 1_795_812_500, iso8601: "" },
      end_at: null,
      ...complement,
    };
  }

  test("une partie relue porte ses chiffres, son lobby et son arme", () => {
    const historique = ouvre();
    historique.enregistreDeStatink([
      deStatink({ kill: 7, assist: 2, death: 3, special: 4, inked: 1105, weapon: { key: "nzap85", name: { en_US: "N-ZAP '85" } } }),
    ]);
    expect(historique.liste(1).parties[0]).toMatchObject({
      lobby: "Match anarchie (ouvert)",
      chiffres: { kill: 7, assist: 2, death: 3, special: 4, inked: 1105 },
    });
    expect(historique.liste(1).parties[0]?.arme).toBeDefined();
  });

  test("une partie relue porte son score et son enjeu ; sans eux, les champs manquent", () => {
    const historique = ouvre();
    historique.enregistreDeStatink([
      deStatink({
        our_team_count: 85,
        their_team_count: 61,
        rank_before: { key: "s+", name: { en_US: "S+" } },
        rank_before_s_plus: 5,
        rank_exp_change: 20,
      }),
    ]);
    historique.enregistreDeLaVeille({ ...DU_PILOTE, id: "u-veille", debut: 1_000 });
    const [relue, annoncee] = historique.liste(2).parties;
    expect(relue).toMatchObject({
      score: { nous: 85, eux: 61, unite: "pts" },
      contexte: { rang: "S+5", pointsDeRang: 20 },
    });
    expect(annoncee).not.toHaveProperty("score");
    expect(annoncee).not.toHaveProperty("contexte");
  });

  test("un Salmon Run relu : reussi ou non selon ses vagues, avec ses oeufs", () => {
    const historique = ouvre();
    historique.enregistreLesJobs([job(), job({ uuid: "j-2", clear_waves: 2, start_at: { time: 1_795_812_000, iso8601: "" } })]);
    expect(historique.liste(10).parties).toMatchObject([
      { nature: "job", id: "j-1", resultat: "Clear", stage: "Spawning Grounds", chiffres: { oeufs: 31, vagues: 3, danger: 100 } },
      { nature: "job", id: "j-2", resultat: "Defeat" },
    ]);
    expect(historique.jobs().map((j) => j.uuid)).toEqual(["j-2", "j-1"]);
    expect(jobReussi({ clear_waves: 3, eggstra_work: true })).toBe(false);
  });

  test("les filtres : regle, resultat, echecs, jour ; la serie n'en tient pas compte", () => {
    const historique = ouvre();
    historique.enregistreDeStatink([
      deStatink(),
      deStatink({ uuid: "u-perdu", id: "6bc680f8-42f6-4e9d-a404-d997ca2b163e", result: "lose", rule: { key: "yagura" }, start_at: { time: 1_795_811_000, iso8601: "" } }),
    ]);
    historique.enregistreDeLaVeille({ nature: "battle", id: "u-echec", debut: 1_795_810_000, statut: "echec", message: "x" });
    historique.enregistreLesJobs([job()]);

    expect(historique.liste(10, { regle: "yagura" }).parties.map((p) => p.id)).toEqual(["u-perdu"]);
    expect(historique.liste(10, { regle: "salmon" }).parties.map((p) => p.id)).toEqual(["j-1"]);
    expect(historique.liste(10, { resultat: "victoire" }).parties.map((p) => p.id)).toEqual(["j-1", DU_PILOTE.id]);
    expect(historique.liste(10, { echecs: true })).toMatchObject({ total: 1, parties: [{ id: "u-echec" }] });
    const jour = new Date(1_795_811_514 * 1000);
    const cle = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
    expect(historique.liste(10, { jour: cle }).total).toBeGreaterThanOrEqual(2);
    expect(historique.liste(10, { jour: "2001-01-01" }).total).toBe(0);
    expect(historique.liste(1, { regle: "yagura" }).serie.length).toBe(4);
  });

  test("les matchs gardes, du plus ancien au plus recent, depuis une date", () => {
    const historique = ouvre();
    historique.enregistreDeStatink([
      deStatink(),
      deStatink({ uuid: "u-ancien", id: "6bc680f8-42f6-4e9d-a404-d997ca2b163e", start_at: { time: 1_000, iso8601: "" } }),
    ]);
    expect(historique.matchs().map((m) => m.uuid)).toEqual(["u-ancien", DU_PILOTE.id]);
    expect(historique.matchs(2_000).map((m) => m.uuid)).toEqual([DU_PILOTE.id]);
    expect(historique.matchs(0, 2_000).map((m) => m.uuid)).toEqual(["u-ancien"]);
    expect(historique.jobs(0, 2_000)).toEqual([]);
    expect(historique.toutes()).toHaveLength(2);
  });
});

describe("derniereSerie", () => {
  const partie = (id: string, debut?: string, fin?: string): PartieDeLHistorique => ({
    nature: "battle",
    id,
    statut: "envoyee",
    source: "veille",
    ...(debut === undefined ? {} : { debut }),
    ...(fin === undefined ? {} : { fin }),
  });

  test("s'arrete a la premiere pause de plus de 30 minutes, comptee de la fin a la reprise", () => {
    expect(
      derniereSerie([
        partie("annonce"),
        partie("c", "2026-11-27T22:40:00Z"),
        // Fin a 22:10, reprise a 22:40 : 30 minutes pile, la serie continue.
        partie("b", "2026-11-27T22:05:00Z", "2026-11-27T22:10:00Z"),
        partie("a", "2026-11-27T21:00:00Z", "2026-11-27T21:05:00Z"),
      ]).map((p) => p.id),
    ).toEqual(["annonce", "c", "b"]);
  });

  test("vide sans partie", () => {
    expect(derniereSerie([])).toEqual([]);
  });
});
