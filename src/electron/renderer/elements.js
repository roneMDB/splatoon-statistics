/**
 * Elements du document et bandeaux de message, partages par tous les modules
 * de la fenetre.
 *
 * Chaque element est type ici une fois pour toutes : ailleurs, `elements.nom`
 * est un `HTMLInputElement` et `.value` se verifie. Qu'un identifiant existe
 * bien dans le document, c'est `tests/electron/renderer.test.ts` qui le tient.
 */

/** Le pont expose par le preload : la fenetre n'a acces a rien d'autre. */
export const api = window.splatoonApi;

export const elements = {
  formulaire: /** @type {HTMLFormElement} */ (document.getElementById("formulaire")),
  bouton: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-previsualiser")),
  nom: /** @type {HTMLInputElement} */ (document.getElementById("champ-nom")),
  equipe: /** @type {HTMLInputElement} */ (document.getElementById("champ-equipe")),
  equipeAdverse: /** @type {HTMLInputElement} */ (document.getElementById("champ-equipe-adverse")),
  objectif: /** @type {HTMLInputElement} */ (document.getElementById("champ-objectif")),
  ressenti: /** @type {HTMLTextAreaElement} */ (document.getElementById("champ-ressenti")),
  blocEquipes: /** @type {HTMLElement} */ (document.getElementById("bloc-equipes")),
  debut: /** @type {HTMLInputElement} */ (document.getElementById("champ-debut")),
  fin: /** @type {HTMLInputElement} */ (document.getElementById("champ-fin")),
  type: /** @type {HTMLSelectElement} */ (document.getElementById("champ-type")),
  lobby: /** @type {HTMLSelectElement} */ (document.getElementById("champ-lobby")),
  compte: /** @type {HTMLInputElement} */ (document.getElementById("champ-compte")),
  liste: /** @type {HTMLUListElement} */ (document.getElementById("sessions-liste")),
  compteSessions: /** @type {HTMLElement} */ (document.getElementById("sessions-compte")),
  listeVide: /** @type {HTMLElement} */ (document.getElementById("sessions-vide")),
  listeErreurs: /** @type {HTMLElement} */ (document.getElementById("sessions-erreurs")),
  progression: /** @type {HTMLElement} */ (document.getElementById("progression")),
  erreur: /** @type {HTMLElement} */ (document.getElementById("erreur")),
  avertissement: /** @type {HTMLElement} */ (document.getElementById("avertissement")),
  succes: /** @type {HTMLElement} */ (document.getElementById("succes")),
  vueFormulaire: /** @type {HTMLElement} */ (document.getElementById("vue-formulaire")),
  onglets: /** @type {HTMLElement} */ (document.getElementById("onglets")),
  ongletSession: /** @type {HTMLButtonElement} */ (document.getElementById("onglet-session")),
  ongletEnvois: /** @type {HTMLButtonElement} */ (document.getElementById("onglet-envois")),
  ongletEnvoisPastille: /** @type {HTMLElement} */ (document.getElementById("onglet-envois-pastille")),
  ongletStatistiques: /** @type {HTMLButtonElement} */ (document.getElementById("onglet-statistiques")),
  statistiques: /** @type {HTMLElement} */ (document.getElementById("statistiques")),
  statsFiltres: /** @type {HTMLElement} */ (document.getElementById("stats-filtres")),
  boutonStatsFiltres: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-stats-filtres")),
  statsFiltresCompte: /** @type {HTMLElement} */ (document.getElementById("stats-filtres-compte")),
  statsResume: /** @type {HTMLElement} */ (document.getElementById("stats-resume")),
  statsPeriode: /** @type {HTMLSelectElement} */ (document.getElementById("stats-periode")),
  statsDates: /** @type {HTMLElement} */ (document.getElementById("stats-dates")),
  statsType: /** @type {HTMLSelectElement} */ (document.getElementById("stats-type")),
  statsMode: /** @type {HTMLSelectElement} */ (document.getElementById("stats-mode")),
  statsStage: /** @type {HTMLSelectElement} */ (document.getElementById("stats-stage")),
  statsArme: /** @type {HTMLSelectElement} */ (document.getElementById("stats-arme")),
  boutonStatsEffacer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-stats-effacer")),
  statsDu: /** @type {HTMLInputElement} */ (document.getElementById("stats-du")),
  statsAu: /** @type {HTMLInputElement} */ (document.getElementById("stats-au")),
  statsEtat: /** @type {HTMLElement} */ (document.getElementById("stats-etat")),
  statsContenu: /** @type {HTMLElement} */ (document.getElementById("stats-contenu")),
  boutonStatsImporter: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-stats-importer")),
  boutonStatsCsv: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-stats-csv")),
  boutonDiscord: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-discord")),
  panneauSession: /** @type {HTMLElement} */ (document.getElementById("panneau-session")),
  vueApercu: /** @type {HTMLElement} */ (document.getElementById("vue-apercu")),
  vueFiche: /** @type {HTMLElement} */ (document.getElementById("vue-fiche")),
  apercuResume: /** @type {HTMLElement} */ (document.getElementById("apercu-resume")),
  apercuMatchs: /** @type {HTMLElement} */ (document.getElementById("apercu-matchs")),
  boutonEnregistrer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-enregistrer")),
  boutonAnnuler: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-annuler")),
  boutonQuitter: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-quitter")),
  boutonDossierPlanches: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-dossier-planches")),
  ficheNom: /** @type {HTMLInputElement} */ (document.getElementById("fiche-nom")),
  ficheType: /** @type {HTMLSelectElement} */ (document.getElementById("fiche-type")),
  ficheEquipe: /** @type {HTMLInputElement} */ (document.getElementById("fiche-equipe")),
  ficheEquipeAdverse: /** @type {HTMLInputElement} */ (document.getElementById("fiche-equipe-adverse")),
  equipesConnues: /** @type {HTMLDataListElement} */ (document.getElementById("equipes-connues")),
  equipesAdversesConnues: /** @type {HTMLDataListElement} */ (document.getElementById("equipes-adverses-connues")),
  ficheObjectif: /** @type {HTMLInputElement} */ (document.getElementById("fiche-objectif")),
  ficheRessenti: /** @type {HTMLTextAreaElement} */ (document.getElementById("fiche-ressenti")),
  compteRenduSections: /** @type {HTMLElement} */ (document.getElementById("compte-rendu-sections")),
  compteRenduTexte: /** @type {HTMLTextAreaElement} */ (document.getElementById("compte-rendu-texte")),
  boutonGenerer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-generer")),
  boutonCopier: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-copier")),
  boutonPlanche: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-planche")),
  boutonPlancheOuvrir: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-planche-ouvrir")),
  plancheEntete: /** @type {HTMLInputElement} */ (document.getElementById("planche-entete")),
  plancheResultat: /** @type {HTMLElement} */ (document.getElementById("planche-resultat")),
  compteRenduOnglets: /** @type {HTMLElement} */ (document.getElementById("compte-rendu-onglets")),
  compteRenduApercu: /** @type {HTMLElement} */ (document.getElementById("compte-rendu-apercu")),
  ongletApercu: /** @type {HTMLButtonElement} */ (document.getElementById("onglet-apercu")),
  ongletMarkdown: /** @type {HTMLButtonElement} */ (document.getElementById("onglet-markdown")),
  vueManche: /** @type {HTMLElement} */ (document.getElementById("vue-manche")),
  manchePosition: /** @type {HTMLElement} */ (document.getElementById("manche-position")),
  mancheResume: /** @type {HTMLElement} */ (document.getElementById("manche-resume")),
  mancheMedailles: /** @type {HTMLElement} */ (document.getElementById("manche-medailles")),
  mancheEquipes: /** @type {HTMLElement} */ (document.getElementById("manche-equipes")),
  boutonManchePrecedente: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-manche-precedente")),
  boutonMancheSuivante: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-manche-suivante")),
  boutonMancheRetour: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-manche-retour")),
  boutonMancheStatink: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-manche-statink")),
  ficheResume: /** @type {HTMLElement} */ (document.getElementById("fiche-resume")),
  ficheMatchs: /** @type {HTMLElement} */ (document.getElementById("fiche-matchs")),
  boutonFicheEnregistrer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-fiche-enregistrer")),
  boutonCompleter: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-completer")),
  boutonSupprimer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-supprimer")),
  boutonRetour: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-retour")),
  titreRecuperation: /** @type {HTMLElement} */ (document.getElementById("titre-recuperation")),
  vueReglages: /** @type {HTMLElement} */ (document.getElementById("vue-reglages")),
  boutonReglages: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-reglages")),
  reglagesChemin: /** @type {HTMLElement} */ (document.getElementById("reglages-chemin")),
  reglagesAttente: /** @type {HTMLElement} */ (document.getElementById("reglages-attente")),
  formulaireReglages: /** @type {HTMLFormElement} */ (document.getElementById("formulaire-reglages")),
  reglageUtilisateur: /** @type {HTMLInputElement} */ (document.getElementById("reglage-utilisateur")),
  reglageTypes: /** @type {HTMLInputElement} */ (document.getElementById("reglage-types")),
  reglagesSections: /** @type {HTMLElement} */ (document.getElementById("reglages-sections")),
  reglageEntete: /** @type {HTMLInputElement} */ (document.getElementById("reglage-entete")),
  reglageDossierSessions: /** @type {HTMLInputElement} */ (document.getElementById("reglage-dossier-sessions")),
  reglageDossierPlanches: /** @type {HTMLInputElement} */ (document.getElementById("reglage-dossier-planches")),
  reglageDossierPictos: /** @type {HTMLInputElement} */ (document.getElementById("reglage-dossier-pictos")),
  reglagesSeuils: /** @type {HTMLElement} */ (document.getElementById("reglages-seuils")),
  reglagesObjectifs: /** @type {HTMLElement} */ (document.getElementById("reglages-objectifs")),
  boutonObjectifAjouter: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-objectif-ajouter")),
  boutonReglagesDefauts: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-reglages-defauts")),
  boutonReglagesRetour: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-reglages-retour")),
  boutonReglagesRedemarrer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-reglages-redemarrer")),
  reglageSansBarres: /** @type {HTMLInputElement} */ (document.getElementById("reglage-sans-barres")),
  reglageSauvegardeAuto: /** @type {HTMLInputElement} */ (document.getElementById("reglage-sauvegarde-auto")),
  reglageSauvegardeDossier: /** @type {HTMLInputElement} */ (document.getElementById("reglage-sauvegarde-dossier")),
  reglageVeilleCommande: /** @type {HTMLInputElement} */ (document.getElementById("reglage-veille-commande")),
  reglageVeilleDistribution: /** @type {HTMLInputElement} */ (document.getElementById("reglage-veille-distribution")),
  reglageVeilleAuDemarrage: /** @type {HTMLInputElement} */ (document.getElementById("reglage-veille-au-demarrage")),
  reglageNavigateur: /** @type {HTMLInputElement} */ (document.getElementById("reglage-navigateur")),
  reglagePartiesAffichees: /** @type {HTMLInputElement} */ (document.getElementById("reglage-parties-affichees")),
  reglageVeilleHeure: /** @type {HTMLInputElement} */ (document.getElementById("reglage-veille-heure")),
  reglageVeilleArret: /** @type {HTMLInputElement} */ (document.getElementById("reglage-veille-arret")),
  reglageNotifications: /** @type {HTMLInputElement} */ (document.getElementById("reglage-notifications")),
  reglageDiscordWebhook: /** @type {HTMLInputElement} */ (document.getElementById("reglage-discord-webhook")),
  reglageClubComptes: /** @type {HTMLInputElement} */ (document.getElementById("reglage-club-comptes")),
  sauvegardeEtat: /** @type {HTMLElement} */ (document.getElementById("sauvegarde-etat")),
  boutonSauvegarder: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-sauvegarder")),
  boutonSauvegardeDossier: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-sauvegarde-dossier")),
  bande: /** @type {HTMLElement} */ (document.getElementById("bande")),
  boutonVeille: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-veille")),
  boutonVerifier: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-verifier")),
  boutonForcer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-forcer")),
  veille: /** @type {HTMLElement} */ (document.getElementById("veille")),
  veilleEtat: /** @type {HTMLElement} */ (document.getElementById("veille-etat")),
  veilleVoyant: /** @type {HTMLElement} */ (document.getElementById("veille-voyant")),
  veilleDecompte: /** @type {HTMLElement} */ (document.getElementById("veille-decompte")),
  veilleDecompteBarre: /** @type {HTMLElement} */ (document.getElementById("veille-decompte-barre")),
  veilleJournalBloc: /** @type {HTMLDetailsElement} */ (document.getElementById("veille-journal-bloc")),
  veilleAlerte: /** @type {HTMLElement} */ (document.getElementById("veille-alerte")),
  veilleAlerteTitre: /** @type {HTMLElement} */ (document.getElementById("veille-alerte-titre")),
  veilleAlerteTexte: /** @type {HTMLElement} */ (document.getElementById("veille-alerte-texte")),
  veilleCapture: /** @type {HTMLImageElement} */ (document.getElementById("veille-capture")),
  veilleEmulateur: /** @type {HTMLElement} */ (document.getElementById("veille-emulateur")),
  boutonEmulateur: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-emulateur")),
  emulateurNote: /** @type {HTMLElement} */ (document.getElementById("emulateur-note")),
  emulateurManuel: /** @type {HTMLElement} */ (document.getElementById("emulateur-manuel")),
  veilleBilan: /** @type {HTMLElement} */ (document.getElementById("veille-bilan")),
  envois: /** @type {HTMLElement} */ (document.getElementById("envois")),
  envoisStatut: /** @type {HTMLElement} */ (document.getElementById("envois-statut")),
  envoisBilan: /** @type {HTMLElement} */ (document.getElementById("envois-bilan")),
  envoisPlage: /** @type {HTMLElement} */ (document.getElementById("envois-plage")),
  envoisFrise: /** @type {HTMLOListElement} */ (document.getElementById("envois-frise")),
  envoisListe: /** @type {HTMLOListElement} */ (document.getElementById("envois-liste")),
  boutonEnvoisRecuperer: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-envois-recuperer")),
  boutonEnvoisPlus: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-envois-plus")),
  boutonEnvoisRelire: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-envois-relire")),
  envoisSynchro: /** @type {HTMLElement} */ (document.getElementById("envois-synchro")),
  envoisFinDeSerie: /** @type {HTMLElement} */ (document.getElementById("envois-fin-de-serie")),
  envoisFiltreMode: /** @type {HTMLSelectElement} */ (document.getElementById("envois-filtre-mode")),
  envoisFiltreResultat: /** @type {HTMLSelectElement} */ (document.getElementById("envois-filtre-resultat")),
  envoisFiltreJour: /** @type {HTMLInputElement} */ (document.getElementById("envois-filtre-jour")),
  envoisFiltreEchecs: /** @type {HTMLInputElement} */ (document.getElementById("envois-filtre-echecs")),
  boutonEnvoisFiltreEfface: /** @type {HTMLButtonElement} */ (document.getElementById("bouton-envois-filtre-efface")),
  veilleJournal: /** @type {HTMLElement} */ (document.getElementById("veille-journal")),
};

/**
 * Affiche un bandeau, ou le cache si le message est vide.
 * @param {HTMLElement} element
 * @param {string | undefined} message
 */
export function bandeau(element, message) {
  element.textContent = message ?? "";
  element.hidden = !message;
}

export function cacheLesBandeaux() {
  for (const cle of /** @type {const} */ (["progression", "erreur", "avertissement", "succes"])) {
    bandeau(elements[cle], "");
  }
}

/**
 * Le texte d'une erreur remontee par le pont, quelle qu'en soit la forme.
 * @param {unknown} erreur
 * @returns {string}
 */
export function messageDe(erreur) {
  if (erreur !== null && typeof erreur === "object" && "message" in erreur) {
    return String(erreur.message);
  }
  return String(erreur);
}
