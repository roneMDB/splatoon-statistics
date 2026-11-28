/**
 * Constantes de l'acces a stat.ink et valeurs par defaut de la CLI.
 *
 * Le compte et les dossiers viennent des reglages (`settings.json`, voir
 * `reglages.ts`) ; le reste est technique et reste ici.
 */

import { REGLAGES } from "./reglages.ts";

export const STATINK_ORIGIN = "https://stat.ink";

/**
 * Cloudflare renvoie 403 aux User-Agent non-navigateur : celui-ci est
 * obligatoire, ce n'est pas une precaution decorative.
 */
export const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/126.0.0.0 Safari/537.36";

/** Compte interroge par defaut. */
export const DEFAULT_USER = REGLAGES.utilisateur;

/** Dossier ou sont ecrits les fichiers de session. */
export const DEFAULT_OUT_DIR = REGLAGES.dossiers.sessions;

/**
 * Dossier ou sont ecrites les planches de manches.
 *
 * A cote des sessions et non dedans : `listSessions` ne lit que des `.json` du
 * dossier des sessions, et un PNG voisin n'a rien a y faire.
 */
export const DEFAULT_PLANCHE_DIR = REGLAGES.dossiers.planches;

/**
 * Pictos et polices du jeu, remplis par `npm run pictos` sur chaque machine.
 * Ignores par git, comme `data/` : ils appartiennent a Nintendo et le depot est
 * public.
 */
export const DEFAULT_PICTOS_DIR = REGLAGES.dossiers.pictos;

/**
 * Plafond de securite : `page=N` trop grand renvoie la derniere page au lieu
 * d'une liste vide, donc une boucle sans garde-fou ne se terminerait jamais.
 */
export const DEFAULT_MAX_PAGES = 20;

/** Tentatives totales par requete (1 essai + 2 reprises). */
export const MAX_ATTEMPTS = 3;

/** Delai de base du backoff exponentiel entre deux tentatives, en ms. */
export const RETRY_BASE_DELAY_MS = 500;

/**
 * Delai au-dela duquel une requete a stat.ink est abandonnee (puis
 * reessayee). Sans lui, une connexion qui ne repond plus bloquait la
 * relecture de l'historique pour toute la vie de l'application.
 */
export const REQUEST_TIMEOUT_MS = 30_000;
