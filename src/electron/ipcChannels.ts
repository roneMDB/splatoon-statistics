/**
 * Contrat entre le processus principal, le preload et la fenetre.
 *
 * Ce fichier n'importe pas `electron` : il est partage par les trois cotes et
 * doit rester chargeable partout, y compris dans les tests.
 */

import type { SessionType } from "../sessionMeta.ts";

/** Noms des canaux IPC. */
export const IPC = {
  /** Inventaire des sessions deja ecrites. */
  listSessions: "sessions:list",
  /** Interroge stat.ink sans rien ecrire, et retient l'apercu. */
  previewSession: "session:preview",
  /** Ecrit l'apercu retenu. */
  saveSession: "session:save",
  /** Recupere a nouveau la fenetre d'une session ecrite, et la complete. */
  completeSession: "session:complete",
  /** Relit une session ecrite, matchs compris. */
  readSession: "session:read",
  /** Change le nom et le type d'une session ecrite. */
  updateSession: "session:update",
  /** Supprime definitivement une session. */
  deleteSession: "session:delete",
  /** Detail complet d'une manche : les 8 joueurs, leur equipement, les medailles. */
  readBattle: "battle:read",
  /**
   * Detail d'une partie envoyee par la veille, lu sur stat.ink par l'adresse
   * de sa page : elle n'appartient encore a aucune session.
   */
  readStatinkBattle: "battle:read-statink",
  /** Les criteres de la note de performance, arme par arme, lus sur Splatelo. */
  criteresDesArmes: "armes:criteres",
  /** L'image de chaque arme. */
  imagesDesArmes: "armes:images",
  /** Toutes les maps du jeu, avec leur vignette. */
  listeDesMaps: "maps:liste",
  /** La vue en grand et les plans d'une map. */
  imagesDeLaMap: "maps:images",
  /** Mon bilan sur chaque map. */
  bilanDesMaps: "maps:bilan",
  /** Mes notes de strategie, toutes maps confondues. */
  notesDesMaps: "maps:notes",
  /** Garde une note de strategie. */
  enregistreNoteDeMap: "maps:note-enregistre",
  /** Redige le compte rendu d'une session ecrite. */
  buildReport: "report:build",
  /** Fabrique la planche de manches d'une session et l'ecrit en PNG. */
  buildPlanche: "planche:build",
  /** Revele le PNG d'une planche dans le gestionnaire de fichiers du systeme. */
  revealPlanche: "planche:reveal",
  /** Ouvre le dossier des planches dans le gestionnaire de fichiers du systeme. */
  openPlancheDir: "planches:open-dir",
  /** Ouvre un lien stat.ink dans le navigateur du systeme. */
  openExternal: "app:open-external",
  /** Met un texte dans le presse-papier du systeme. */
  copyToClipboard: "app:clipboard",
  /**
   * Ferme l'application depuis la fenetre. Sous WSLg, la decoration de
   * fenetre du systeme manque a l'appel assez souvent pour qu'un bouton dans
   * la page soit la seule sortie fiable.
   */
  quitApp: "app:quit",
  /** Avancement d'une recuperation en cours, page par page. */
  fetchProgress: "session:fetch-progress",
  /**
   * Listes fermees du noyau. Sans ce canal, la fenetre redeclarerait les
   * lobbies et les types en dur, et les deux listes finiraient par diverger.
   */
  choices: "app:choices",
  /** Reglages en vigueur, ceux du fichier, les valeurs par defaut et leurs descriptions. */
  readSettings: "settings:read",
  /** Valide et ecrit `settings.json`. Pris en compte au prochain demarrage. */
  saveSettings: "settings:save",
  /** Redemarre l'application, pour appliquer des reglages enregistres. */
  relaunchApp: "app:relaunch",
  /** Polices du jeu, pictos de regle, motif et forme de la fenetre. */
  habillage: "app:habillage",
  /** Destination, derniere sauvegarde reussie et echec eventuel. */
  backupStatus: "backup:status",
  /** Sauvegarde tout de suite, sans attendre la prochaine ecriture. */
  runBackup: "backup:run",
  /** Ouvre le dossier de sauvegarde dans le gestionnaire de fichiers du systeme. */
  openBackupDir: "backup:open-dir",
  /** Etat de la veille s3s : statut, phase, parties envoyees, journal. */
  veilleEtat: "veille:etat",
  /** Lance la veille s3s (`s3s-sync -r -M 60` par defaut). */
  veilleStart: "veille:start",
  /** Arrete la veille s3s comme un Ctrl+C : la verification finale a lieu. */
  veilleStop: "veille:stop",
  /** Fait verifier s3s tout de suite, sans attendre la fin de la minute. */
  veilleVerifie: "veille:verifie",
  /** Arrete la synchro qui tient le verrou de s3s, puis lance la veille. */
  veilleForce: "veille:force",
  /** Chaque changement d'etat de la veille, decompte compris. */
  veilleProgress: "veille:progress",
  /** Capture de l'emulateur laissee par STU, en URL `data:`. */
  veilleCapture: "veille:capture",
  /** Les dernieres parties envoyees, de la base, et ou en est la relecture de stat.ink. */
  historiqueListe: "historique:liste",
  /** Relit les derniers matchs du compte sur stat.ink (au plus toutes les 5 min, sauf force). */
  historiqueSynchronise: "historique:synchronise",
  /** L'historique a change : la fenetre relit sa liste. */
  historiqueProgress: "historique:progress",
  /** Lit tout le journal du compte sur stat.ink, page par page, et ses Salmon Run. */
  historiqueImporteTout: "historique:importe-tout",
  /** Ecrit l'historique en CSV, a l'endroit choisi dans une boite de dialogue. */
  historiqueExporteCsv: "historique:exporte-csv",
  /** La serie vient de finir (30 min sans partie) : la fenetre propose son compte rendu. */
  serieTerminee: "historique:serie-terminee",
  /** Les statistiques d'une periode et de filtres, calculees sur la base. */
  statistiques: "statistiques:ecran",
  /** La rotation en cours et suivante, avec mon bilan sur chaque stage. */
  statistiquesRotation: "statistiques:rotation",
  /** Derniere serie comparee aux habitudes, et alerte de fatigue. */
  statistiquesSerie: "statistiques:serie",
  /** Note de performance sur sa propre periode, avec les autres filtres. */
  statistiquesNote: "statistiques:note",
  /** Les comptes du club sur leurs derniers matchs. */
  statistiquesClub: "statistiques:club",
  /** Envoie le compte rendu et la derniere planche sur le webhook Discord. */
  discordEnvoie: "discord:envoie",
  /** Relance la veille : son rattrapage renvoie les parties absentes de stat.ink. */
  veilleRenvoie: "veille:renvoie",
  /** Etat de l'emulateur Android de STU, relu a la demande, avec le bouton a afficher. */
  emulateurEtat: "emulateur:etat",
  /** Ouvre l'emulateur avec sa fenetre, pour se reconnecter a la Nintendo Switch App. */
  emulateurOuvre: "emulateur:ouvre",
  /** Eteint Android proprement (sync puis reboot -p), sans fermer la fenetre. */
  emulateurEteint: "emulateur:eteint",
  /** Chaque changement d'etat de l'emulateur. */
  emulateurProgress: "emulateur:progress",
} as const;

/** Ce que l'ecran des reglages recoit a l'ouverture. */
export type EcranDesReglages = {
  /** Fichier lu et ecrit, pour que l'ecran dise ou vont les modifications. */
  chemin: string;
  /** Contenu du fichier, complete par les valeurs par defaut. */
  reglages: import("../reglages.ts").Reglages;
  /** Ce que l'application utilise en ce moment, lu au demarrage. */
  actifs: import("../reglages.ts").Reglages;
  defauts: import("../reglages.ts").Reglages;
  descriptions: typeof import("../reglages.ts").DESCRIPTION_DES_SEUILS;
  sections: readonly { cle: string; libelle: string }[];
  /** Armes auxquelles l'ecran propose d'attacher un objectif, par nom francais. */
  armes: readonly { cle: string; nom: string }[];
  /** Vrai quand le fichier differe de ce qui tourne : un redemarrage est attendu. */
  enAttente: boolean;
  /** Le fichier est illisible ou invalide ; `reglages` vaut alors `actifs`. */
  erreur?: string;
};

/** Ce que le formulaire de la fenetre envoie pour lancer une recuperation. */
export type FetchSessionFormInput = {
  user: string;
  name?: string;
  /** Valide contre SESSION_TYPES avant tout appel reseau. */
  type?: string;
  /** Saisies facultatives, ecrites telles quelles avec la session. */
  objectif?: string;
  ressenti?: string;
  nomEquipe?: string;
  nomEquipeAdverse?: string;
  /** Format du noyau : `YYYY-MM-DD HH:mm` ou `YYYY-MM-DD HH:mm:ss`, heure locale. */
  from: string;
  /** Par defaut : maintenant. */
  to?: string;
  /** Valide contre KNOWN_LOBBIES avant tout appel reseau. */
  lobby?: string;
  maxPages?: number;
};

/** Ce que la fenetre envoie pour obtenir le detail d'une manche. */
export type ReadBattleInput = {
  path: string;
  /** Identifiant de la manche, tel que `BattleRow` le porte. */
  uuid: string;
};

/** Ce que la fenetre envoie pour obtenir un compte rendu. */
export type BuildReportInput = {
  path: string;
  /** Noms de sections. Valides contre SECTIONS avant toute lecture. */
  sections: string[];
  objectif?: string;
  ressenti?: string;
  /** Saisie en cours ; prime sur les noms d'equipe enregistres. */
  nomEquipe?: string;
  nomEquipeAdverse?: string;
};

/** Ce que la fenetre envoie pour obtenir une planche. */
export type BuildPlancheInput = {
  path: string;
  /** Saisie en cours ; prime sur les noms d'equipe enregistres. */
  nomEquipe?: string;
  nomEquipeAdverse?: string;
  /**
   * Pose le compte rendu dessine en tete de planche. Memes champs que
   * `BuildReportInput`, valides de la meme facon.
   */
  entete?: {
    sections: string[];
    objectif?: string;
    ressenti?: string;
  };
};

/** Type du pont expose a la fenetre par le preload. */
export type SplatoonApi = {
  listSessions: () => Promise<import("../sessionList.ts").ListSessionsResult>;
  previewSession: (
    input: FetchSessionFormInput,
  ) => Promise<import("./sessionFetchHandler.ts").SessionPreview>;
  /** `ajoutees` n'est present que si la session existait deja et a ete completee. */
  saveSession: (
    previewId: string,
    /** Uuid des parties decochees dans l'apercu. */
    exclues?: string[],
  ) => Promise<import("../sessionList.ts").SessionSummary & { ajoutees?: number }>;
  /** Rattrape les manches que stat.ink a recues depuis, sans toucher aux saisies. */
  completeSession: (
    path: string,
  ) => Promise<import("./sessionFetchHandler.ts").SessionCompletee>;
  readSession: (path: string) => Promise<{
    summary: import("../sessionList.ts").SessionSummary;
    rows: import("../battleRows.ts").BattleRow[];
  }>;
  updateSession: (input: {
    path: string;
    name?: string;
    type?: string;
    objectif?: string;
    ressenti?: string;
    nomEquipe?: string;
    nomEquipeAdverse?: string;
  }) => Promise<import("../sessionList.ts").SessionSummary>;
  deleteSession: (path: string) => Promise<void>;
  /** Detail d'une manche, deja traduit. */
  readBattle: (
    input: ReadBattleInput,
  ) => Promise<import("../battleDetail.ts").BattleDetail>;
  /** Detail d'une partie lue sur stat.ink. Refuse toute adresse qui n'est pas celle d'un match. */
  readStatinkBattle: (url: string) => Promise<import("../battleDetail.ts").BattleDetail>;
  /** `undefined` si Splatelo n'a jamais pu etre lu. `metsAJour` : le relit tout de suite, et rejette en cas d'echec. */
  criteresDesArmes: (metsAJour?: boolean) => Promise<import("../notePerf.ts").CriteresDesArmes | undefined>;
  /** Image de chaque arme, en URI `data:`, par cle stat.ink. */
  imagesDesArmes: () => Promise<Record<string, string>>;
  /** Toutes les maps, noms francais et anglais. */
  listeDesMaps: () => Promise<import("../maps.ts").MapDuJeu[]>;
  /** Vue en grand et plans par mode d'une map, par cle stat.ink. */
  imagesDeLaMap: (cle: string) => Promise<import("../maps.ts").ImagesDeLaMap>;
  /** Mon bilan par cle de map ; une map jamais jouee est absente. */
  bilanDesMaps: (lieu: import("../bilanDesMaps.ts").Lieu) => Promise<Record<string, import("../bilanDesMaps.ts").BilanDeMap>>;
  notesDesMaps: () => Promise<import("../notesDesMaps.ts").NotesDesMaps>;
  /** Un texte vide efface la note. */
  enregistreNoteDeMap: (note: { cle: string; sujet: import("../notesDesMaps.ts").Sujet; texte: string }) => Promise<void>;
  /** Rend le compte rendu en Markdown, pret a etre colle. */
  buildReport: (input: BuildReportInput) => Promise<string>;
  /**
   * Fabrique les images de la planche de la session et rend ou elles ont ete
   * ecrites. `pressePapier` vaut `"indisponible"` quand le systeme n'a pas
   * accepte la premiere image - le cas sous WSLg : les fichiers, eux, sont
   * toujours ecrits.
   */
  buildPlanche: (
    input: BuildPlancheInput,
  ) => Promise<import("./plancheHandler.ts").ResultatPlanche>;
  /**
   * Revele le PNG d'une planche dans le gestionnaire de fichiers. Refuse tout
   * chemin hors du dossier des planches. Rend `"copie"` quand la machine ne
   * sait pas le faire directement (WSL sans `explorer.exe` atteignable) : le
   * chemin est alors mis dans le presse-papier plutot que de laisser croire
   * a une ouverture.
   */
  revealPlanche: (path: string) => Promise<"ouvert" | "copie">;
  /**
   * Ouvre une URL stat.ink dans le navigateur. Refuse toute autre origine.
   * Rend `"copie"` quand la machine ne sait pas ouvrir de lien : l'adresse est
   * alors mise dans le presse-papier.
   */
  openExternal: (url: string) => Promise<"ouvert" | "copie">;
  copyToClipboard: (texte: string) => Promise<void>;
  /**
   * Ouvre le dossier des planches dans le gestionnaire de fichiers. Rend
   * `"copie"` quand la machine ne sait pas le faire : son chemin est alors mis
   * dans le presse-papier.
   */
  openPlancheDir: () => Promise<"ouvert" | "copie">;
  /** Ferme l'application : la fenetre ne peut pas quitter le processus seule. */
  quitApp: () => Promise<void>;
  readSettings: () => Promise<EcranDesReglages>;
  /** Rend les reglages tels qu'ils seront lus, et si un redemarrage est attendu. */
  saveSettings: (
    brut: unknown,
  ) => Promise<{ reglages: import("../reglages.ts").Reglages; enAttente: boolean }>;
  relaunchApp: () => Promise<void>;
  backupStatus: () => Promise<import("../sauvegarde.ts").EtatDeSauvegarde>;
  /** Rend l'etat une fois la copie finie, reussie ou non : l'echec est dans `erreur`. */
  runBackup: () => Promise<import("../sauvegarde.ts").EtatDeSauvegarde>;
  /** Refuse tant qu'aucune sauvegarde n'a cree le dossier. Memes retours que `openPlancheDir`. */
  openBackupDir: () => Promise<"ouvert" | "copie">;
  /**
   * De quoi habiller la fenetre aux couleurs du jeu. `sansBarres` dit si la
   * fenetre doit dessiner sa propre bande de titre, deplacable.
   */
  habillage: () => Promise<
    import("../report/pictos.ts").Habillage & {
      motif: string;
      sansBarres: boolean;
      hauteurBande: number;
    }
  >;
  veilleEtat: () => Promise<import("../veille.ts").EtatDeVeille>;
  veilleStart: () => Promise<import("../veille.ts").EtatDeVeille>;
  /** Rend la main des que l'arret est transmis, sans attendre la fin de la veille. */
  veilleStop: () => Promise<import("../veille.ts").EtatDeVeille>;
  /** Rend la main des que la demande est transmise ; la verification suit par `onVeilleProgress`. */
  veilleVerifie: () => Promise<import("../veille.ts").EtatDeVeille>;
  /** Rend la main une fois la veille relancee, ou l'echec constate (2 min 45 au plus). */
  veilleForce: () => Promise<import("../veille.ts").EtatDeVeille>;
  /** `undefined` si la capture est illisible. */
  veilleCapture: (chemin: string) => Promise<string | undefined>;
  /** Renvoie la fonction de desabonnement. */
  onVeilleProgress: (listener: (etat: import("../veille.ts").EtatDeVeille) => void) => () => void;
  historiqueListe: (
    limite: number,
    filtre?: import("../historique.ts").FiltreDeLHistorique,
  ) => Promise<import("./historiqueHandler.ts").EtatDeLHistorique>;
  /** Rend la main a la fin de la recuperation ; l'avancement suit par `onHistoriqueProgress`. */
  historiqueImporteTout: () => Promise<void>;
  /** Le chemin ecrit, ou `undefined` si la boite de dialogue a ete fermee. */
  historiqueExporteCsv: () => Promise<string | undefined>;
  /** Renvoie la fonction de desabonnement. */
  onSerieTerminee: (listener: () => void) => () => void;
  statistiques: (
    filtres: import("./statistiquesHandler.ts").Filtres,
  ) => Promise<import("./statistiquesHandler.ts").EcranDesStatistiques>;
  statistiquesNote: (
    filtres: import("./statistiquesHandler.ts").Filtres,
  ) => Promise<import("../statistiques.ts").SuiviDeLaNote | undefined>;
  statistiquesSerie: () => Promise<import("../serie.ts").ResumeDeSerie | undefined>;
  statistiquesRotation: () => Promise<import("../rotation.ts").CreneauDeRotation[]>;
  statistiquesClub: (force?: boolean) => Promise<import("./statistiquesHandler.ts").CompteDuClub[]>;
  /** Rend le nombre de messages postes. */
  discordEnvoie: (input: { texte?: string; planche?: boolean }) => Promise<number>;
  /** Rend la main une fois la veille relancee. */
  veilleRenvoie: () => Promise<import("../veille.ts").EtatDeVeille>;
  /** Rend la main une fois la relecture finie (ou sautee). */
  historiqueSynchronise: (force?: boolean) => Promise<void>;
  /** Renvoie la fonction de desabonnement. */
  onHistoriqueProgress: (listener: () => void) => () => void;
  emulateurEtat: () => Promise<import("./emulateurHandler.ts").EtatAffiche>;
  /** Rend la main une fois l'emulateur allume, ou l'echec constate. */
  emulateurOuvre: () => Promise<import("./emulateurHandler.ts").EtatAffiche>;
  /** Rend la main une fois l'emulateur eteint, ou l'echec constate. */
  emulateurEteint: () => Promise<import("./emulateurHandler.ts").EtatAffiche>;
  /** Renvoie la fonction de desabonnement. */
  onEmulateurProgress: (
    listener: (etat: import("./emulateurHandler.ts").EtatAffiche) => void,
  ) => () => void;
  /** Renvoie la fonction de desabonnement. */
  onFetchProgress: (
    listener: (progress: import("../fetchSession.ts").FetchPageProgress) => void,
  ) => () => void;
  /** Listes fermees, pour que la fenetre ne duplique pas les valeurs du noyau. */
  choices: () => Promise<{
    lobbies: readonly { cle: string; libelle: string }[];
    sessionTypes: readonly SessionType[];
    /** Types qui appellent equipes, objectif et ressenti a la recuperation. */
    typesAvecEquipes: readonly SessionType[];
    defaultUser: string;
    /** Sections de compte rendu proposees, dans l'ordre du document. */
    reportSections: readonly { cle: string; libelle: string; coche: boolean }[];
    /** Case « compte rendu en tete de planche » cochee a l'ouverture. */
    enteteParDefaut: boolean;
  }>;
};
