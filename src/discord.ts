/**
 * Envoi du compte rendu et de la planche sur un salon Discord, par webhook.
 *
 * Un message Discord tient 2 000 caracteres et 10 pieces jointes : le compte
 * rendu est coupe entre deux lignes, et un bloc de code coupe en deux est
 * referme puis rouvert, pour que chaque morceau s'affiche seul.
 */

/** Longueur maximale d'un message Discord. */
export const MESSAGE_MAX = 2000;

/** Pieces jointes au plus par message. */
export const PIECES_JOINTES_MAX = 10;

const BARRIERE = "```";

/**
 * Coupe `texte` en messages d'au plus `max` caracteres, entre deux lignes.
 * Une ligne plus longue qu'un message est coupee net.
 */
export function decoupePourDiscord(texte: string, max = MESSAGE_MAX): string[] {
  // Place gardee pour refermer un bloc de code : « \n``` ».
  const reserve = BARRIERE.length + 1;
  const largeur = max - 2 * reserve;
  const lignes = texte
    .replace(/\s+$/, "")
    .split("\n")
    .flatMap((ligne) => {
      if (ligne.length <= largeur) return [ligne];
      const bouts: string[] = [];
      for (let debut = 0; debut < ligne.length; debut += largeur) bouts.push(ligne.slice(debut, debut + largeur));
      return bouts;
    });

  const morceaux: string[] = [];
  const garde = (paquet: string[]) => {
    const morceau = paquet.join("\n").trim();
    if (morceau !== "" && morceau !== BARRIERE) morceaux.push(morceau);
  };

  let courant: string[] = [];
  let dansUnBloc = false;
  for (const ligne of lignes) {
    const basculeLeBloc = ligne.trimStart().startsWith(BARRIERE);
    const blocApres: boolean = basculeLeBloc ? !dansUnBloc : dansUnBloc;
    const taille = [...courant, ligne].join("\n").length + (blocApres ? reserve : 0);
    if (courant.length > 0 && taille > max) {
      // Un bloc de code coupe en deux est referme ici et rouvert au suivant.
      garde(dansUnBloc ? [...courant, BARRIERE] : courant);
      courant = dansUnBloc ? [BARRIERE] : [];
    }
    courant.push(ligne);
    dansUnBloc = blocApres;
  }
  garde(courant);
  return morceaux;
}

export type ImageAEnvoyer = { nom: string; contenu: Uint8Array };

type Poste = (adresse: string, init: RequestInit) => Promise<Response>;

/** Poste un message ; un 429 attend le delai que Discord indique, une fois. */
async function poste(fetcher: Poste, adresse: string, init: () => RequestInit, attends: (ms: number) => Promise<void>) {
  for (let tentative = 1; ; tentative += 1) {
    const reponse = await fetcher(adresse, { ...init(), signal: AbortSignal.timeout(60_000) });
    if (reponse.ok) return;
    if (reponse.status === 429 && tentative === 1) {
      const corps = (await reponse.json().catch(() => ({}))) as { retry_after?: number };
      await attends(Math.ceil((corps.retry_after ?? 1) * 1000));
      continue;
    }
    const detail = await reponse.text().catch(() => "");
    throw new Error(`Discord a refusé le message (statut ${reponse.status}) ${detail.slice(0, 200)}`.trim());
  }
}

/**
 * Envoie le texte (coupe si besoin), puis les images par lots de dix.
 * Rend le nombre de messages postes.
 */
export async function envoieSurDiscord(
  envoi: { webhook: string; texte?: string; images?: readonly ImageAEnvoyer[] },
  dependances: { fetch?: Poste; attends?: (ms: number) => Promise<void> } = {},
): Promise<number> {
  const fetcher = dependances.fetch ?? ((adresse, init) => fetch(adresse, init));
  const attends = dependances.attends ?? ((ms) => new Promise<void>((fin) => setTimeout(fin, ms)));
  const adresse = `${envoi.webhook}?wait=true`;
  let messages = 0;

  for (const morceau of decoupePourDiscord(envoi.texte ?? "")) {
    await poste(
      fetcher,
      adresse,
      () => ({
        method: "POST",
        headers: { "content-type": "application/json" },
        // Pas de mention : un « @everyone » dans un nom d'equipe ne doit sonner personne.
        body: JSON.stringify({ content: morceau, allowed_mentions: { parse: [] } }),
      }),
      attends,
    );
    messages += 1;
  }

  const images = envoi.images ?? [];
  for (let debut = 0; debut < images.length; debut += PIECES_JOINTES_MAX) {
    const lot = images.slice(debut, debut + PIECES_JOINTES_MAX);
    await poste(
      fetcher,
      adresse,
      () => {
        const formulaire = new FormData();
        formulaire.append("payload_json", JSON.stringify({ allowed_mentions: { parse: [] } }));
        lot.forEach((image, indice) => {
          formulaire.append(`files[${indice}]`, new Blob([image.contenu], { type: "image/png" }), image.nom);
        });
        return { method: "POST", body: formulaire };
      },
      attends,
    );
    messages += 1;
  }
  return messages;
}
