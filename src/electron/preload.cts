/**
 * Pont entre la fenetre et le processus principal.
 *
 * La fenetre n'a aucun acces a Node : elle ne voit que les fonctions
 * exposees ici.
 *
 * Deux contraintes expliquent la forme inhabituelle de ce fichier :
 *
 * 1. Il est ecrit en `.cts`, donc emis en CommonJS, malgre le `"type":
 *    "module"` du depot : c'est ce qu'attend le chargeur de preload.
 * 2. Il n'importe **que** `electron`. Le bac a sable (`sandbox: true`) fournit
 *    un chargeur reduit, incapable de resoudre un module local : importer
 *    `./ipcChannels.ts` fait echouer le preload en silence, et la fenetre se
 *    retrouve sans pont. Les noms de canaux sont donc redeclares ici, et
 *    `tests/electron/preload.test.ts` interdit qu'ils divergent de `IPC`.
 */

import { contextBridge, ipcRenderer } from "electron";

const CANAUX = {
  listSessions: "sessions:list",
  previewSession: "session:preview",
  saveSession: "session:save",
  completeSession: "session:complete",
  readSession: "session:read",
  updateSession: "session:update",
  deleteSession: "session:delete",
  readBattle: "battle:read",
  readStatinkBattle: "battle:read-statink",
  criteresDesArmes: "armes:criteres",
  imagesDesArmes: "armes:images",
  listeDesMaps: "maps:liste",
  imagesDeLaMap: "maps:images",
  bilanDesMaps: "maps:bilan",
  notesDesMaps: "maps:notes",
  enregistreNoteDeMap: "maps:note-enregistre",
  buildReport: "report:build",
  buildPlanche: "planche:build",
  revealPlanche: "planche:reveal",
  openPlancheDir: "planches:open-dir",
  openExternal: "app:open-external",
  copyToClipboard: "app:clipboard",
  quitApp: "app:quit",
  fetchProgress: "session:fetch-progress",
  choices: "app:choices",
  readSettings: "settings:read",
  saveSettings: "settings:save",
  relaunchApp: "app:relaunch",
  habillage: "app:habillage",
  backupStatus: "backup:status",
  runBackup: "backup:run",
  openBackupDir: "backup:open-dir",
  veilleEtat: "veille:etat",
  veilleStart: "veille:start",
  veilleStop: "veille:stop",
  veilleVerifie: "veille:verifie",
  veilleForce: "veille:force",
  veilleProgress: "veille:progress",
  veilleCapture: "veille:capture",
  historiqueListe: "historique:liste",
  historiqueSynchronise: "historique:synchronise",
  historiqueProgress: "historique:progress",
  historiqueImporteTout: "historique:importe-tout",
  historiqueExporteCsv: "historique:exporte-csv",
  serieTerminee: "historique:serie-terminee",
  statistiques: "statistiques:ecran",
  statistiquesRotation: "statistiques:rotation",
  statistiquesSerie: "statistiques:serie",
  statistiquesNote: "statistiques:note",
  statistiquesClub: "statistiques:club",
  discordEnvoie: "discord:envoie",
  veilleRenvoie: "veille:renvoie",
  emulateurEtat: "emulateur:etat",
  emulateurOuvre: "emulateur:ouvre",
  emulateurEteint: "emulateur:eteint",
  emulateurProgress: "emulateur:progress",
} as const;

contextBridge.exposeInMainWorld("splatoonApi", {
  listSessions: () => ipcRenderer.invoke(CANAUX.listSessions),

  previewSession: (input: unknown) =>
    ipcRenderer.invoke(CANAUX.previewSession, input),

  saveSession: (previewId: string, exclues?: string[]) =>
    ipcRenderer.invoke(CANAUX.saveSession, previewId, exclues),

  completeSession: (path: string) =>
    ipcRenderer.invoke(CANAUX.completeSession, path),

  readSession: (path: string) => ipcRenderer.invoke(CANAUX.readSession, path),

  updateSession: (input: unknown) =>
    ipcRenderer.invoke(CANAUX.updateSession, input),

  deleteSession: (path: string) =>
    ipcRenderer.invoke(CANAUX.deleteSession, path),

  readBattle: (input: unknown) => ipcRenderer.invoke(CANAUX.readBattle, input),

  readStatinkBattle: (url: string) => ipcRenderer.invoke(CANAUX.readStatinkBattle, url),

  criteresDesArmes: (metsAJour?: boolean) => ipcRenderer.invoke(CANAUX.criteresDesArmes, metsAJour === true),

  imagesDesArmes: () => ipcRenderer.invoke(CANAUX.imagesDesArmes),

  listeDesMaps: () => ipcRenderer.invoke(CANAUX.listeDesMaps),

  imagesDeLaMap: (cle: string) => ipcRenderer.invoke(CANAUX.imagesDeLaMap, cle),

  bilanDesMaps: (lieu: string) => ipcRenderer.invoke(CANAUX.bilanDesMaps, lieu),

  notesDesMaps: () => ipcRenderer.invoke(CANAUX.notesDesMaps),

  enregistreNoteDeMap: (note: unknown) => ipcRenderer.invoke(CANAUX.enregistreNoteDeMap, note),

  buildReport: (input: unknown) => ipcRenderer.invoke(CANAUX.buildReport, input),

  buildPlanche: (input: unknown) =>
    ipcRenderer.invoke(CANAUX.buildPlanche, input),

  revealPlanche: (path: string) => ipcRenderer.invoke(CANAUX.revealPlanche, path),

  openPlancheDir: () => ipcRenderer.invoke(CANAUX.openPlancheDir),

  openExternal: (url: string) => ipcRenderer.invoke(CANAUX.openExternal, url),

  copyToClipboard: (texte: string) =>
    ipcRenderer.invoke(CANAUX.copyToClipboard, texte),

  choices: () => ipcRenderer.invoke(CANAUX.choices),

  readSettings: () => ipcRenderer.invoke(CANAUX.readSettings),

  saveSettings: (brut: unknown) => ipcRenderer.invoke(CANAUX.saveSettings, brut),

  relaunchApp: () => ipcRenderer.invoke(CANAUX.relaunchApp),

  habillage: () => ipcRenderer.invoke(CANAUX.habillage),

  backupStatus: () => ipcRenderer.invoke(CANAUX.backupStatus),

  runBackup: () => ipcRenderer.invoke(CANAUX.runBackup),

  openBackupDir: () => ipcRenderer.invoke(CANAUX.openBackupDir),

  veilleEtat: () => ipcRenderer.invoke(CANAUX.veilleEtat),

  veilleStart: () => ipcRenderer.invoke(CANAUX.veilleStart),

  veilleStop: () => ipcRenderer.invoke(CANAUX.veilleStop),

  veilleVerifie: () => ipcRenderer.invoke(CANAUX.veilleVerifie),

  veilleForce: () => ipcRenderer.invoke(CANAUX.veilleForce),

  veilleCapture: (chemin: string) => ipcRenderer.invoke(CANAUX.veilleCapture, chemin),

  /** Abonnement durable : la fenetre suit la veille tant qu'elle est ouverte. */
  onVeilleProgress: (listener: (etat: unknown) => void) => {
    const handler = (_event: unknown, etat: unknown) => listener(etat);
    ipcRenderer.on(CANAUX.veilleProgress, handler);
    return () => {
      ipcRenderer.removeListener(CANAUX.veilleProgress, handler);
    };
  },

  historiqueListe: (limite: number, filtre?: unknown) => ipcRenderer.invoke(CANAUX.historiqueListe, limite, filtre),

  historiqueImporteTout: () => ipcRenderer.invoke(CANAUX.historiqueImporteTout),

  historiqueExporteCsv: () => ipcRenderer.invoke(CANAUX.historiqueExporteCsv),

  onSerieTerminee: (listener: () => void) => {
    const handler = () => listener();
    ipcRenderer.on(CANAUX.serieTerminee, handler);
    return () => {
      ipcRenderer.removeListener(CANAUX.serieTerminee, handler);
    };
  },

  statistiques: (filtres: unknown) => ipcRenderer.invoke(CANAUX.statistiques, filtres),

  statistiquesNote: (filtres: unknown) => ipcRenderer.invoke(CANAUX.statistiquesNote, filtres),
  statistiquesSerie: () => ipcRenderer.invoke(CANAUX.statistiquesSerie),
  statistiquesRotation: () => ipcRenderer.invoke(CANAUX.statistiquesRotation),

  statistiquesClub: (force?: boolean) => ipcRenderer.invoke(CANAUX.statistiquesClub, force === true),

  discordEnvoie: (input: unknown) => ipcRenderer.invoke(CANAUX.discordEnvoie, input),

  veilleRenvoie: () => ipcRenderer.invoke(CANAUX.veilleRenvoie),

  historiqueSynchronise: (force?: boolean) => ipcRenderer.invoke(CANAUX.historiqueSynchronise, force === true),

  /** Abonnement durable : la fenetre relit sa liste a chaque changement. */
  onHistoriqueProgress: (listener: () => void) => {
    const handler = () => listener();
    ipcRenderer.on(CANAUX.historiqueProgress, handler);
    return () => {
      ipcRenderer.removeListener(CANAUX.historiqueProgress, handler);
    };
  },

  emulateurEtat: () => ipcRenderer.invoke(CANAUX.emulateurEtat),

  emulateurOuvre: () => ipcRenderer.invoke(CANAUX.emulateurOuvre),

  emulateurEteint: () => ipcRenderer.invoke(CANAUX.emulateurEteint),

  onEmulateurProgress: (listener: (etat: unknown) => void) => {
    const handler = (_event: unknown, etat: unknown) => listener(etat);
    ipcRenderer.on(CANAUX.emulateurProgress, handler);
    return () => {
      ipcRenderer.removeListener(CANAUX.emulateurProgress, handler);
    };
  },

  /** Ferme l'application : la fenetre ne peut pas quitter le processus seule. */
  quitApp: () => ipcRenderer.invoke(CANAUX.quitApp),

  /** Renvoie de quoi se desabonner : la fenetre le fait apres chaque recuperation. */
  onFetchProgress: (listener: (progress: unknown) => void) => {
    const handler = (_event: unknown, progress: unknown) => listener(progress);
    ipcRenderer.on(CANAUX.fetchProgress, handler);
    return () => {
      ipcRenderer.removeListener(CANAUX.fetchProgress, handler);
    };
  },
});
