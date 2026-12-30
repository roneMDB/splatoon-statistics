/**
 * Mes notes de strategie, par map et par mode, dans un fichier JSON du dossier
 * de donnees de l'application.
 *
 * Ce texte est ecrit a la main et n'existe nulle part ailleurs : un fichier
 * illisible est signale, jamais remplace, et chaque ecriture passe par un
 * fichier temporaire renomme ensuite.
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { stagesConnus } from "./libelles.fr.ts";

/** `general` : la note vaut pour toute la map. */
export const SUJETS = ["general", "area", "yagura", "hoko", "asari", "nawabari"] as const;
export type Sujet = (typeof SUJETS)[number];

/** Notes par cle de map, puis par sujet ; une note vide n'est pas gardee. */
export type NotesDesMaps = Record<string, Partial<Record<Sujet, string>>>;

export const TAILLE_MAXIMALE_D_UNE_NOTE = 5000;

export function creeLesNotesDesMaps(chemin: string) {
  /** Les ecritures passent l'une apres l'autre : chacune relit ce que la precedente a ecrit. */
  let file: Promise<unknown> = Promise.resolve();

  async function lisLeFichier(): Promise<NotesDesMaps> {
    let texte: string;
    try {
      texte = await readFile(chemin, "utf8");
    } catch (erreur) {
      if ((erreur as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw erreur;
    }
    try {
      const lu: unknown = JSON.parse(texte);
      if (typeof lu === "object" && lu !== null && !Array.isArray(lu)) return lu as NotesDesMaps;
    } catch {
      // Traite comme un contenu inattendu, juste apres.
    }
    throw new Error(`Le fichier de notes « ${chemin} » est illisible : il n'a pas été modifié.`);
  }

  async function ecris(cle: string, sujet: Sujet, texte: string): Promise<void> {
    const notes = await lisLeFichier();
    const { [sujet]: _ancienne, ...autres } = notes[cle] ?? {};
    const siennes = texte.trim() === "" ? autres : { ...autres, [sujet]: texte };
    if (Object.keys(siennes).length === 0) delete notes[cle];
    else notes[cle] = siennes;
    await mkdir(dirname(chemin), { recursive: true });
    const temporaire = `${chemin}.partiel`;
    await writeFile(temporaire, `${JSON.stringify(notes, null, 2)}\n`, "utf8");
    await rename(temporaire, chemin);
  }

  return {
    async lis(): Promise<NotesDesMaps> {
      await file.catch(() => {});
      return lisLeFichier();
    },
    /** Garde une note ; un texte vide l'efface. */
    async enregistre(entree: unknown): Promise<void> {
      const { cle, sujet, texte } = (entree ?? {}) as Record<string, unknown>;
      if (!stagesConnus().some((stage) => stage.cle === cle)) throw new Error("Cette map est inconnue.");
      if (!(SUJETS as readonly unknown[]).includes(sujet)) throw new Error("Ce mode est inconnu.");
      if (typeof texte !== "string" || texte.length > TAILLE_MAXIMALE_D_UNE_NOTE) throw new Error("Note trop longue.");
      const ecriture = file.catch(() => {}).then(() => ecris(cle as string, sujet as Sujet, texte));
      file = ecriture;
      await ecriture;
    },
  };
}
