import { describe, expect, test } from "vitest";
import { derniereSerie, ouvreLHistorique, type PartieDeLHistorique } from "../src/historique.ts";
import type { StatinkBattle } from "../src/statink/types.ts";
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
