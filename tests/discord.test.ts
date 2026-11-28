import { describe, expect, test, vi } from "vitest";
import { decoupePourDiscord, envoieSurDiscord } from "../src/discord.ts";

describe("decoupePourDiscord", () => {
  test("un texte court reste entier", () => {
    expect(decoupePourDiscord("## Titre\n\nbilan\n")).toEqual(["## Titre\n\nbilan"]);
    expect(decoupePourDiscord("")).toEqual([]);
  });

  test("coupe entre deux lignes, chaque morceau sous la limite", () => {
    const texte = Array.from({ length: 30 }, (_, i) => `ligne ${i} ${"x".repeat(20)}`).join("\n");
    const morceaux = decoupePourDiscord(texte, 200);
    expect(morceaux.length).toBeGreaterThan(1);
    for (const morceau of morceaux) expect(morceau.length).toBeLessThanOrEqual(200);
    expect(morceaux.join("\n")).toBe(texte);
  });

  test("un bloc de code coupe est referme puis rouvert", () => {
    const texte = ["avant", "```", ...Array.from({ length: 20 }, (_, i) => `rang ${i} ${"y".repeat(10)}`), "```", "apres"].join("\n");
    const morceaux = decoupePourDiscord(texte, 120);
    for (const morceau of morceaux) {
      expect(morceau.length).toBeLessThanOrEqual(120);
      expect((morceau.match(/```/g) ?? []).length % 2).toBe(0);
    }
  });

  test("une ligne trop longue est coupee net", () => {
    const morceaux = decoupePourDiscord("z".repeat(500), 100);
    expect(morceaux.every((m) => m.length <= 100)).toBe(true);
    expect(morceaux.join("")).toBe("z".repeat(500));
  });
});

describe("envoieSurDiscord", () => {
  const webhook = "https://discord.com/api/webhooks/1/abc";

  test("poste le texte sans mention, puis les images par lots de dix", async () => {
    const fetch = vi.fn(async (_adresse: string, _init: RequestInit) => new Response("{}", { status: 200 }));
    const images = Array.from({ length: 12 }, (_, i) => ({ nom: `planche-${i}.png`, contenu: new Uint8Array([1, 2]) }));
    const messages = await envoieSurDiscord({ webhook, texte: "bonjour @everyone", images }, { fetch });
    expect(messages).toBe(3);
    expect(fetch.mock.calls[0]?.[0]).toBe(`${webhook}?wait=true`);
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body as string)).toEqual({ content: "bonjour @everyone", allowed_mentions: { parse: [] } });
    const lot = fetch.mock.calls[1]?.[1].body as FormData;
    expect([...lot.keys()].filter((cle) => cle.startsWith("files["))).toHaveLength(10);
  });

  test("attend le delai d'un 429 puis reessaie ; une autre erreur remonte", async () => {
    const fetch = vi
      .fn<(adresse: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ retry_after: 0.5 }), { status: 429 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    const attends = vi.fn(async () => {});
    await envoieSurDiscord({ webhook, texte: "x" }, { fetch, attends });
    expect(attends).toHaveBeenCalledWith(500);

    const refus = vi.fn(async () => new Response("Unknown Webhook", { status: 404 }));
    await expect(envoieSurDiscord({ webhook, texte: "x" }, { fetch: refus })).rejects.toThrow(/statut 404/);
  });
});
