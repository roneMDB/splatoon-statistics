# splatoon-statistics

Récupère les matchs d'une session Splatoon 3 (intra, scrim, compétition) depuis
[stat.ink](https://stat.ink) et les stocke en JSON brut, un fichier par session.

Deux façades sur le même noyau : une **application de bureau** et une **ligne de
commande**. À partir des fichiers stockés, l'application rédige aussi les **comptes
rendus de session** à coller dans Discord.

## Prérequis

Node ≥ 22 (pour `fetch` et `node:util.parseArgs` natifs). Aucune clé d'API : le
journal de matchs stat.ink est public.

La ligne de commande n'a aucune dépendance de runtime et s'exécute directement sur
les sources. L'application de bureau, elle, repose sur Electron (dépendance de
développement) et passe par une compilation, cantonnée à son propre chemin.

```bash
npm install
```

## L'application

```bash
npm run app
```

Une fenêtre s'ouvre : les sessions déjà récupérées à gauche, le formulaire de
nouvelle récupération à droite. **Prévisualiser** interroge stat.ink et affiche
les matchs trouvés sans rien écrire ; **Enregistrer** écrit exactement ce que
l'aperçu montrait, sans second appel réseau.

Cliquer une session ouvre sa fiche : ses matchs, son nom, son type, les noms d'équipe, l'objectif
qu'on s'était fixé et son ressenti, tous modifiables. On peut aussi l'y supprimer,
après confirmation.

stat.ink reçoit souvent les dernières manches avec retard : la fiche affiche l'heure
de la dernière manche reçue, et **Compléter la session** récupère à nouveau la même
fenêtre (même compte, mêmes filtres) pour ajouter celles arrivées depuis. Ce que vous
avez saisi (nom, type, objectif, ressenti, équipes) n'est pas touché.

Cliquer une **manche** ouvre son détail : les huit joueurs avec leur arme, leurs
statistiques et leurs trois pièces d'équipement, les médailles, le score et la durée.
On passe d'une manche à l'autre sans revenir en arrière, et un bouton ouvre la page
stat.ink du match.

### Veille s3s

La veille part seule à l'ouverture de l'application (réglage « Lancer la veille
à l'ouverture de l'application »), et le bouton **Lancer la veille s3s**, en haut
de la colonne des sessions, la relance. Elle lance `s3s-sync -r -M 60` dans WSL :
vos parties partent sur stat.ink au fil de la session, sans terminal ouvert.
Sous le bouton, l'application dit où en est la veille (rattrapage, attente avec le décompte avant la prochaine vérification,
rafraîchissement des jetons) et en fait le bilan. À droite, cinq onglets :
**Nouvelle session** (le formulaire de récupération), **Statistiques** (voir
plus bas), **Armes** (les critères de performance de Splatelo pour chaque arme, avec son image et ses noms français et anglais), **Maps** (voir plus bas) et **Parties envoyées**, ouvert au lancement, qui liste les parties jour
par jour : heure, mode, stage, résultat et score, mes chiffres (kills/assistances/morts ·
spéciaux, ou œufs d'or et vagues en Salmon Run), puis « envoyée ✓ » avec un lien
vers stat.ink, ou « échec de l'envoi » (la réponse de stat.ink au survol) et un
bouton **Renvoyer**, qui relance la veille : son rattrapage (`-r`) renvoie ce qui
manque à stat.ink. Une seconde ligne, plus discrète, donne le lobby, l'arme, la durée,
l'encrage, et selon le match le rang, les points gagnés ou perdus et la puissance
(stage et danger en Salmon Run). Une ligne de match se déplie sur mes indicateurs (ratio,
participation, éliminations et encre par minute, part d'encre, place dans
l'équipe), les statistiques des huit joueurs avec le total de chaque équipe, et
mon équipement ; un clic sur un joueur ouvre ses propres indicateurs et son
équipement. Chaque joueur reçoit une note de performance selon son arme, d'après la
méthode publiée par [Splatelo](https://splatelo.esportbros.tv) : 1 est la moyenne de
l'arme. « Pourquoi … ? », à déplier, en détaille le calcul, critère par critère : facteur de
l'arme, attendu, fait, poids et effet sur la note. Les facteurs d'arme sont relus sur leur site au lancement, une fois par jour au plus, et gardés
en local (**Mettre à jour**, dans l'onglet Armes, les relit tout de suite) ; sans eux, les parties s'affichent sans note. Des
filtres (mode, résultat, jour, échecs seulement) bornent la liste. En tête, la
dernière série (parties séparées de moins de 30 minutes) : bilan, série de
victoires ou de défaites en cours, frise, et « Récupérer ces parties », qui
remplit la fenêtre du formulaire. Trente minutes après la dernière partie, la
série est déclarée finie : une notification donne son bilan, et un résumé
dépliable la compare aux 30 jours d'avant (victoires, note, K/A/M, spéciaux,
meilleure partie et la moins bonne). Pendant la série, une **alerte de fatigue** (notification et
bandeau, une notification par série) propose une pause quand, sur les cinq dernières parties, au
moins trois sont perdues et la note passe sous 90 % de l'habitude ; jamais avant
la sixième partie, ni en match privé.
Un journal dépliable montre la sortie brute.

La veille peut aussi partir seule chaque jour à une heure donnée, et s'arrêter
seule après un temps sans partie (réglages `veille.heureDeDemarrage` et
`veille.arretApresMinutes`). Les notifications du système (réglage
`notifications`) signalent une partie envoyée quand la fenêtre est en
arrière-plan, un envoi raté, la fin d'une série, l'alerte de fatigue et l'arrêt automatique.

La liste survit au redémarrage : elle est gardée dans une base SQLite,
`historique.sqlite`, dans le dossier de données de l'application
(`%APPDATA%\Splatoon Statistics` sous Windows). Deux sources s'y rejoignent par
l'`uuid` du match : ce que la veille envoie, échecs compris, et les 100 derniers
matchs du compte relus sur stat.ink, et ses Salmon Run — au démarrage, au retour
sur la fenêtre (au plus toutes les 5 minutes) ou par **Relire stat.ink**. Les
envois du cron y apparaissent donc aussi. **Tout récupérer depuis stat.ink**
(onglet Statistiques) lit le journal entier, page par page, une seconde entre deux
pages. Le match complet y est gardé : une
ligne déjà relue se déplie sans réseau. Le nombre de parties montrées d'abord, puis
ajoutées par **Voir plus**, est le réglage « Parties affichées » (30 par défaut). SQLite vient de Node (`node:sqlite`),
sans module natif ; supprimer le fichier vide simplement l'historique, qui se
remplit de nouveau à la relecture suivante. La sauvegarde en garde une copie
(voir « Sauvegarde et restauration »).

### Statistiques

L'onglet **Statistiques** calcule tout sur l'historique, sans réseau. La carte
**Note de performance** suit la note série après série, avec sa moyenne glissante sur 10 séries, par arme et par mode, sur la période des filtres ou
sur la sienne, choisie sur la carte (tout l'historique compris). Le bouton
**Filtres** déplie les critères, résumés à côté de lui : la période (ce jour
depuis minuit, 7, 30, 90 jours, tout, ou entre deux dates et heures ; sans heure
de fin, jusqu'à maintenant), le type de partie (un lobby — classique, anarchie,
Match X, privé… —, un type de session enregistrée — intra, scrim… —, ses matchs
retrouvés par `uuid`, ou les seuls Salmon Run), le mode, le stage et l'arme.
Chaque liste ne propose que ce que la base contient, avec son nombre de parties.
Un critère de match écarte les Salmon Run. On y trouve : bilan (taux de victoire, K/A/M, spéciaux par partie et par minute,
encrage face à la moyenne du lobby, rang moyen dans l'équipe, KO, parties
serrées, durée), puis par mode, par stage, par arme et par lobby ; une grille
mode × stage colorée du rose (ça coûte) au jaune (ça tient) ; la courbe série
après série (taux de victoire, morts) ; la fatigue (selon la place de la partie
dans la série et l'heure) ; les armes adverses face auxquelles on perd le plus ;
records et médailles ; rang anarchie et puissance X ; coéquipiers fréquents ;
objectifs par arme tenus série après série ; Salmon Run (réussite, œufs, par carte
et par arme). S'y ajoutent :

- **la rotation en cours** et la suivante, lues sur
  [splatoon3.ink](https://splatoon3.ink), avec mon bilan dans ce mode sur chaque
  stage en jeu ;
- **le club** : les comptes stat.ink du réglage `club.comptes`, comparés sur
  leurs 100 derniers matchs, à la demande ;
- **les sessions enregistrées** : bilan contre chaque équipe adverse nommée, et
  ressenti saisi face au résultat ;
- **Exporter en CSV** : tout l'historique, en CSV pour Excel (séparateur `;`).

### Maps

L'onglet **Maps** liste les maps du jeu, nom français et anglais, avec mon taux
de victoire sur chacune et celles de la rotation en cours. On les trie par nom, des
plus faibles ou des plus fortes (au moins 5 parties décidées, sinon la map finit
la liste), et le bilan compte toutes mes parties, les matchs privés ou les
parties en ligne. Une map s'ouvre sur :

- sa vue en grand et son plan vu de dessus dans chaque mode ;
- mon bilan, tous modes confondus ou mode par mode : victoires, note, K/A/M,
  meilleure arme, dernières parties, et ce qu'il faut **travailler** (victoires,
  morts, spéciaux, éliminations en retrait de mes moyennes dans ce mode ; règles
  dans `src/bilanDesMaps.ts`) ;
- mes **notes de stratégie**, pour la map et pour chaque mode, enregistrées au
  fil de la frappe dans `notes-maps.json`, à côté de l'historique.

**Préparer une compétition** réunit les maps et modes annoncés : plan, bilan,
points à travailler et notes de chaque manche. **Tirage au sort** compose une
série pour une intra : jamais deux fois la même map, des modes qui tournent, et
une liste à coller dans Discord ou à ajouter à la préparation.

#### Le pilote de s3s

L'application ne lit pas le texte de s3s : s3s passe par un pilote,
`outils/s3s_pilote.py`, qui écrit un événement JSON par ligne (préfixe
`@@splatoon-veille`) — partie envoyée avec ses heures, sa règle et son stage,
décompte, vérification, rattrapage, jetons expirés. Il ne parle que lorsque
l'application pose `SPLATOON_VEILLE_EVENEMENTS=1` : sous cron, `cron.log` reste
tel quel. Le bouton « Vérifier maintenant » lui envoie SIGUSR1. Seuls les messages
de STU et d'`upload.sh` sont encore lus comme du texte.

Le pilote est branché dans `~/repositories/s3s/stu-run.py` (variable `PILOTE`),
qui le glisse entre Python et `s3s.py`. Si s3s tourne sans pilote, la veille le signale et ne suit rien.
Le pilote n'importe s3s qu'en module et enrobe quelques-unes de ses fonctions :
le dépôt de s3s n'est pas modifié. Ses tests : `npm run test:pilote`.

Quand STU n'arrive pas à ouvrir SplatNet3, ou abandonne la recherche des jetons,
un encart orange le dit sous le bouton, avec le dernier écran de l'émulateur et la
marche à suivre ; une notification part aussi, et l'icône clignote dans la barre
des tâches. L'encart disparaît dès que s3s repart avec des jetons valides.

**Arrêter la veille** revient à faire Ctrl+C : s3s fait sa vérification finale,
puis l'envoi vers splashcat.ink a lieu, ce qui peut prendre une minute ou plus.
Fermer l'application pendant une veille l'arrête de la même façon ; elle se
termine seule, et sa sortie complète reste dans
`~/.cache/splatoon-statistics/veille.log`. Si une synchro tourne déjà (le cron),
la veille ne démarre pas et l'application le dit.

La commande et la distribution WSL se changent dans les réglages (clé `veille`).
Depuis Windows, la commande passe par `wsl.exe` ; sous WSL, elle est lancée
directement.

#### La veille tourne en boucle sur les jetons

Symptôme : la veille reste sur le rafraîchissement des jetons, et le journal
répète `Open SplatNet3 app - attempt 1/3`, `Result of the pixel search: found = False`,
puis `Could not find all requested tokens`. La dernière capture
`~/repositories/splatnet3-token-util/AAAA-MM-JJ_HH-MM-SS.png` montre la Nintendo
Switch App sur l'écran **Sign In** : la session Nintendo de l'émulateur est perdue,
et rien ne se réparera seul.

1. **Arrêter la veille** (bouton, ou fermer l'application). Si une synchro du cron
   tient le verrou : `fuser -v /tmp/s3s-upload.lock` donne le processus,
   `ps -o pgid= -p <pid>` son groupe, et `kill -INT -<pgid>` l'arrête.
2. **Ouvrir l'émulateur avec sa fenêtre** : bouton « Ouvrir l'émulateur », à côté
   de celui de la veille (STU le lance sans fenêtre). Sans l'application :
   `~/Android/boot-window.sh`.
3. Dans la Nintendo Switch App, toucher **Sign In** et se reconnecter jusqu'à
   l'accueil de l'appli.
4. **Éteindre Android proprement**, sans fermer la fenêtre : bouton « Éteindre
   l'émulateur », ou fermer l'application, qui éteint l'émulateur qu'elle a
   ouvert. Sans l'application :
   `source ~/Android/env.sh && adb shell sync && adb shell reboot -p`.
   Fermer la fenêtre ne suffit pas : l'émulateur enregistre un instantané rapide
   au lieu d'éteindre Android, et STU, qui démarre à froid (`-no-snapshot-load`),
   retrouve la Switch App déconnectée.
5. Relancer la veille. STU doit obtenir les jetons dès la première tentative.

Le cron horaire passe à la minute 0 : se reconnecter en dehors de ce moment.

### Application Windows

```bash
npm run pictos         # une fois : les pictos sont embarqués dans le paquet
npm run app:package    # produit dist-app/Splatoon Statistics-<version>-win.zip
npm run app:deploy     # l'installe côté Windows, avec un raccourci au menu Démarrer
```

`app:deploy` copie `dist-app/win-unpacked` dans
`%LOCALAPPDATA%\Programs\Splatoon Statistics` (installation pour un seul
utilisateur, sans droits d'administrateur) et remplace la version précédente en
entier. Il refuse de tourner tant que l'application est ouverte : Windows
verrouille ses fichiers.

Le paquet se construit depuis WSL, sans Wine : c'est une archive, sans
installateur ni signature (d'où `signAndEditExecutable: false` - l'exécutable
garde l'icône d'Electron). L'archive sert à qui n'a pas WSL ; sinon,
`app:deploy` fait le travail. L'application tourne alors en natif : rien de ce qui
suit sur WSL ne la concerne.

L'icône est un dessin original (`build/icone.svg`) : une tache d'encre et trois
barres. `npm run icone` en tire `build/icon.png` et `build/icon.ico`, versionnés.
L'exécutable la reçoit au packaging par `rcedit`, lancé directement sous WSL
(`scripts/apresPackaging.cjs`) : electron-builder, lui, passerait par Wine.

Par défaut, la fenêtre n'a ni barre de titre ni barre de menu : l'application
dessine sa propre bande aux couleurs du jeu, qu'on saisit pour déplacer la
fenêtre, et garde les boutons du système à droite. Le réglage
`fenetreSansBarres: false` (écran Réglages, groupe Général) rend la barre du
système.

La version packagée travaille dans `Documents\Splatoon Statistics` :
`settings.json`, `data\sessions` et `data\planches` y vivent, comme à la racine
du dépôt en développement. Les pictos sont lus dans le paquet
(`resources\splatoon`), sauf si `settings.json` fixe `dossiers.pictos`. Voir
`src/electron/demarrage.ts`.

Les deux mondes ne partagent pas leurs données : pour reprendre les sessions
récupérées sous WSL, on copie `data/sessions` dans le dossier Documents, comme
pour une restauration (voir « Sauvegarde et restauration » ci-dessous).

### Sauvegarde et restauration

L'application copie ses données dans `C:\Users\<nom>\Mon Drive\Splatoon Statistics`,
le dossier que synchronise Google Drive pour ordinateur. Un Drive en anglais
(`My Drive`) est reconnu aussi.

- **Ce qui est copié :** `settings.json` (le compte, les objectifs, les seuils)
  et `data\sessions`, rangés comme dans `Documents\Splatoon Statistics`, et
  `historique.sqlite`, l'historique des parties : un instantané cohérent de la
  base (`VACUUM INTO`), recopié seulement si son contenu a changé, et
  `notes-maps.json`, les notes de stratégie (à remettre dans
  `%APPDATA%\Splatoon Statistics` pour les restaurer). Les
  planches se regénèrent depuis les sessions, et le cache `.resumes.json` se
  reconstruit seul : ils ne sont pas copiés.
- **Quand :** quelques secondes après chaque modification (session récupérée,
  complétée ou éditée, réglages enregistrés), et au démarrage pour rattraper une
  copie qui aurait échoué, Drive hors ligne par exemple. Une copie en attente
  part avant la fermeture. Seuls les fichiers nouveaux ou modifiés sont recopiés.
- **Ce qui n'est jamais fait :** la copie ne supprime rien. Une session effacée
  dans l'application reste dans la sauvegarde, et Drive garde l'historique des
  versions de chaque fichier.
- **Où le voir :** l'écran Réglages, groupe Sauvegarde, montre la destination,
  la date de la dernière copie réussie et le dernier échec. Il propose
  « Sauvegarder maintenant » et « Ouvrir le dossier ». On y change aussi de
  dossier (`sauvegarde.dossier`, un chemin absolu, par exemple
  `G:\Mon Drive\Splatoon Statistics` si Drive est monté en lecteur) ou on coupe
  la copie automatique (`sauvegarde.automatique: false`).

Si `Mon Drive` n'existe pas, parce que Drive n'est pas installé, la sauvegarde
échoue et l'écran le dit. Elle ne crée pas ce dossier : ce serait un dossier
ordinaire, non synchronisé, qui ferait illusion.

#### Réinstaller l'application et retrouver ses données

1. Sur la nouvelle machine, installer Google Drive pour ordinateur, se connecter
   et attendre que `Mon Drive\Splatoon Statistics` soit synchronisé.
2. Installer l'application : dézipper `Splatoon Statistics-<version>-win.zip`
   où l'on veut, ou lancer `npm run app:deploy` depuis WSL.
3. La lancer une fois, puis la fermer. Elle crée `Documents\Splatoon Statistics`.
4. Copier **le contenu** de `Mon Drive\Splatoon Statistics` (`settings.json` et
   le dossier `data`) dans `Documents\Splatoon Statistics`, en remplaçant les
   fichiers existants.
5. Relancer l'application. Les sessions réapparaissent dans la liste, et la
   sauvegarde reprend vers le même dossier.

Un `settings.json` restauré qui fixe des dossiers ailleurs que `data\...`
(`dossiers.sessions`, `dossiers.planches`) garde ces chemins. S'ils n'existent
pas sur la nouvelle machine, on les corrige dans l'écran Réglages, ou on retire
la clé `dossiers` du fichier.

#### Ouvrir un lien sous WSL

Deux échecs silencieux se cumulent, et aucun ne remonte à l'application :
`shell.openExternal` d'Electron délègue à `xdg-open` et **réussit même quand celui-ci
est absent** ; et `xdg-open` lui-même se lance puis échoue faute de navigateur — le
cas normal sous WSL, où le navigateur vit du côté Windows.

L'application vérifie donc elle-même qu'un navigateur est atteignable. À défaut, elle
**copie l'adresse** et le signale, au lieu de laisser croire à une ouverture.

Pour l'ouverture directe, le plus simple est d'indiquer le navigateur dans les
réglages (champ « Navigateur », clé `navigateur`) : un chemin Windows comme
`C:\Program Files\Mozilla Firefox\firefox.exe` y est accepté tel quel, et traduit
vers `/mnt/c/...` sous WSL. Sinon, deux chemins par l'environnement :

```bash
# Pointer vers le navigateur Windows (à mettre dans ~/.zshrc ou ~/.bashrc)
export BROWSER="/mnt/c/Users/<vous>/AppData/Local/Vivaldi/Application/vivaldi.exe"

# Ou installer le pont WSL, qui s'enregistre comme navigateur par défaut
sudo apt install wslu
```

#### Fabriquer une planche sous WSL

Sous WSLg, capturer une planche peut échouer sur `UnknownVizError` : le
processus GPU de Chromium ne survit pas au rendu hors écran, l'échec
s'aggrave d'un lancement à l'autre, et l'application finit par ne plus
démarrer du tout — le preload n'étant plus chargé.

Deux mesures, sur les vraies sessions de l'utilisateur (13 et 21 manches, soit
4 374 et 6 947 px de haut) :

| Configuration | Captures réussies |
|---|---|
| Témoin, aucun drapeau | 0 / 6 |
| `--use-angle=swiftshader` en ligne de commande | 6 / 6, puis 3 / 8 plus tard |
| `appendSwitch("use-angle","swiftshader")` depuis le code | 3 / 6 |
| `app.disableHardwareAcceleration()` | 1 / 6 |
| `--use-angle=swiftshader` plus reprise jusqu'à 5 essais | 7 / 8 |

Deux remèdes en découlent, tous deux dans l'application :

1. **`npm run app` ne lance plus `electron .` directement** mais passe par
   `src/lanceApp.ts`, qui pose `--use-angle=swiftshader` sur la **vraie ligne
   de commande** du processus, sous WSL seulement — Chromium lit ce drapeau
   avant que le code applicatif s'exécute, ce qu'un `appendSwitch` posé de
   l'intérieur (toujours présent dans `src/electron/main.ts`, et qui aide un
   peu à lui seul) ne peut pas garantir.
2. **La fabrication d'une planche réessaie jusqu'à 5 fois**
   (`fabriqueLaPlancheAvecReprise` dans `src/electron/plancheHandler.ts`),
   avec des outils neufs à chaque tentative : la panne résiduelle est
   intermittente, et une reprise la rattrape le plus souvent.

Si les cinq tentatives échouent quand même, l'application le dit clairement
plutôt que de rester bloquée : le rendu graphique de la machine ne répond
plus, c'est un défaut connu de WSLg, et relancer l'application — ou WSL lui-même
si elle ne redémarre plus — rétablit généralement la capture.

#### Retrouver la planche dans l'explorateur Windows

La planche s'écrit côté Linux (`/home/…/data/planches/…png`), mais c'est dans
l'explorateur Windows qu'on va la chercher pour la glisser dans Discord — un
chemin Linux n'y mène à rien.

Sous WSL, l'application affiche donc l'équivalent Windows du chemin plutôt
que le chemin Linux, converti sans appel externe (`versCheminWindows` dans
`src/wsl.ts`) : un disque monté sous `/mnt/<lettre>` devient ce disque
(`/mnt/c/Users/x` → `C:\Users\x`), et tout le reste devient un chemin UNC vers
la distribution (`/home/erwan/x.png` → `\\wsl.localhost\Ubuntu\home\erwan\x.png`).
Sans nom de distribution disponible, elle retombe sur le chemin Linux plutôt
que d'inventer.

Le bouton **Ouvrir le dossier**, à côté de **Fabriquer la planche**, lance
`explorer.exe /select,<chemin Windows>` pour l'y sélectionner directement.
Comme pour l'ouverture d'un lien, l'application vérifie d'abord qu'`explorer.exe`
est atteignable dans le `PATH` plutôt que de le supposer ; sinon, elle copie
le chemin dans le presse-papier et le dit, au lieu de laisser croire à une
ouverture. Son code de sortie, lui, ne prouve rien : `explorer.exe` le rend à
1 même quand il réussit (mesuré sur la machine de développement), donc
l'application ne l'attend ni ne le lit.

Les dates se saisissent au sélecteur natif, le lobby et le type se choisissent
dans des listes, et la fenêtre est pré-remplie sur la soirée en cours. La
progression défile page par page pendant la récupération.

Sous WSL2, l'affichage passe par WSLg, sans configuration particulière.

## Le compte rendu

En bas de la fiche, cinq sections se cochent puis se rédigent d'un clic (la dernière se tait sans session précédente du même type) :

| Section | Ce qu'elle répond |
|---|---|
| Courbe de session | Quand la session a-t-elle basculé ? |
| Bulletin de rôle | Ai-je tenu mon poste, comparé à mes coéquipiers ? |
| Carte des modes | Quel mode nous coûte des manches ? |
| Scouting adverse | À quoi faisait-on face ? |
| Progression | Ai-je progressé depuis la session précédente du même type ? |

Deux onglets : **Aperçu** montre le rendu tel que Discord l'affichera, **Markdown**
le texte source. **Copier** met le Markdown dans le presse-papier dans les deux cas.

> Les données chiffrées sortent en **blocs de code**, pas en tableaux Markdown :
> Discord ne rend pas ces derniers et en affiche les barres verticales telles
> quelles. Un bloc de code y est rendu à chasse fixe, donc réellement aligné — en
> contrepartie, il n'accepte ni gras ni emoji, et les colonnes doivent rester
> courtes.

La rédaction est **déterministe** : des règles détectent les faits, remplissent des
gabarits, et n'écrivent une phrase que si le fait est constaté — pas de décrochage
annoncé sans série de défaites. Aucun modèle de langage n'intervient ; deux fois la
même session donnent deux fois le même texte. Les seuils sont réunis dans
`src/report/seuils.ts`.

Seuls l'objectif, le ressenti et, facultativement, le nom de mon équipe et celui de
l'équipe adverse sont saisis à la main, et ils sont enregistrés dans le fichier de
session. Le nom d'équipe est porté par chaque session et non par les réglages : une
équipe change de nom, et une ancienne session garde celui qu'elle avait. La fiche
propose en suggestion les noms déjà saisis, le plus récent d'abord. Une fois
saisis, ils s'affichent sous le titre (« Gloup Squad vs Les Calamars »), en tête du
scouting et titrent chaque camp sur les cartes de la planche, à la place de
« Nous » et « Eux ».

Les adversaires sont désignés par leur pseudo, leur arme dominante à côté.

```bash
npm run report -- data/sessions/Gloup_20260911-2000_20260911-2301.json
npm run report -- <fichier> --sections role,modes
npm run report -- <fichier> --planche
npm run report -- <fichier> --equipe "Gloup Squad" --equipe-adverse "Les Calamars"
```

La ligne de commande imprime le même document sur la sortie standard ; elle sert à
travailler une formulation sans relancer l'application.

Avec `--planche`, elle écrit le HTML de la planche dans `data/planches/` au lieu
d'imprimer le compte rendu. Le PNG, lui, ne sort que de l'application : la
capture demande Electron, que la ligne de commande n'a pas.

### D'où vient le français

stat.ink n'en publie aucun, pas même sur ses référentiels : il ne sert que l'anglais
et le japonais. Les tables vivent donc dans le dépôt.

| Quoi | Source | Fichier |
|---|---|---|
| 25 cartes | Localisation officielle du jeu, confirmée par [sendou.ink](https://github.com/sendou-ink/sendou.ink/tree/main/locales/fr-EU) | `src/libelles.fr.ts` |
| 5 modes | Idem, à la casse compétitive de sendou.ink | `src/libelles.fr.ts` |
| 172 armes | sendou.ink, jointes aux clés stat.ink par leur alias numérique | `src/armes.fr.ts` |
| 55 médailles | [Wiki français du jeu](https://fr.splatoonwiki.org/wiki/Médaille) | `src/medailles.fr.ts` |

Les armes portent les deux langues (« Liquidateur (Splattershot) ») : le français est
ce qu'affiche le jeu, l'anglais ce qu'emploient la communauté compétitive et les
outils d'analyse.

La traduction a lieu dans le noyau, avant l'IPC (`src/battleRows.ts`) : la fenêtre
n'importe rien et ne peut donc pas traduire elle-même. Le tableau de matchs, le
compte rendu et le récapitulatif de la ligne de commande parlent ainsi la même langue.

Une clé inconnue retombe sur l'anglais plutôt que de casser l'affichage : une carte
ajoutée par une mise à jour s'affichera en anglais en attendant d'être traduite.

Trois pièges vérifiés, chacun tenu par un test :

- `yagura` (Tower Control) est l'**Expédition Risquée**, `hoko` (Rainmaker) la
  **Mission Bazookarpe**. Les intervertir ne se voit pas à la lecture.
- Les capacités d'équipement ne peuvent pas être jointes par acronyme : *Special
  Power Up* et *Sub Power Up* donnent tous deux `SPU`, *Ink Recovery Up* et *Ink
  Resistance Up* tous deux `IRU`.
- Les médailles sont traduites **en entier**, rang compris : le français ne place
  pas toujours le rang en tête — « № 1 du coup de main », mais « Cible privilégiée
  № 1 ».

### La planche de manches

**Fabriquer la planche** rend une image unique — toutes les manches de la session
rangées sur deux colonnes, les huit joueurs de chacune avec leur arme, leurs
chiffres et les médailles. C'est ce que la session se postait autrefois en
captures d'écran, une par manche.

Une image plutôt qu'un bloc de texte parce que le détail ne tient pas dans
Discord : un bloc de manche pèse ~700 caractères, treize manches ~9 000, pour
une limite de 2 000 par message.

Le PNG est écrit dans `data/planches/`, et **aussi** mis dans le presse-papier —
quand le système l'accepte. Sous WSL, il ne l'accepte pas toujours : le
presse-papier image ne franchit pas la frontière Windows aussi fiablement que le
texte. L'application relit donc le presse-papier pour vérifier qu'il a bien reçu
l'image, et le dit franchement quand ce n'est pas le cas — comme elle le fait
déjà pour l'ouverture de liens. Le fichier, lui, est toujours écrit : il suffit
de le glisser dans Discord.

Contrairement au compte rendu, la planche **nomme les adversaires**. Elle ne
juge pas : elle reproduit le tableau de fin de manche que les huit joueurs ont
déjà vu à l'écran. La règle de l'arme continue de tenir dans les sections
analytiques, où un chiffre porte un verdict.

La case **Poser le compte rendu en tête de la planche** ajoute en haut le compte
rendu dessiné avec les pictos du jeu : score, courbe, armes, modes et stages.
Ces pictos et polices appartiennent à Nintendo et ne sont pas dans le dépôt.
Lancez une fois `npm run pictos` pour les télécharger dans `assets/splatoon/`.
Sans eux, l'en-tête s'affiche quand même, avec les noms à la place des pictos.

## La ligne de commande

```bash
npm run fetch -- --from "2026-08-04 21:00" --to "2026-08-04 23:59" --lobby private --name "Scrim contre Les Corsaires" --type scrim
```

```
Compte  : @Gloup
Fenetre : 8/4/2026, 9:00:00 PM -> 8/4/2026, 11:59:00 PM
Lobby   : private

13 match(s) dans la fenetre (2 page(s) lue(s), arret : page-deja-vue).
Bilan   : 7V - 6D
  2026-08-04T19:44:28+00:00  private  Expédition Risquée  Marché Grefin  Victoire
  ...

Session : Scrim contre Les Corsaires (scrim)
Ecrit dans data/sessions/Gloup_20260804-2100_20260804-2359.json
```

### Options

| Option | Défaut | Rôle |
|---|---|---|
| `--from <datetime>` | *obligatoire* | Début de la session, en **heure locale** |
| `--to <datetime>` | maintenant | Fin de la session |
| `--user <pseudo>` | `Gloup` | Compte stat.ink interrogé |
| `--name <texte>` | *demandé à l'écran* | Nom de la session, ex. `Scrim contre Les Corsaires` |
| `--type <valeur>` | aucun | `intra`, `scrim`, `compet`, `open` ou `autre` |
| `--lobby <valeur>` | aucun filtre | `private` = intras / scrims / compétitions |
| `--out <dossier>` | `data/sessions` | Dossier de sortie |
| `--max-pages <n>` | `20` | Plafond de pages parcourues |
| `--help` | | Aide |

Les dates s'écrivent `YYYY-MM-DD HH:mm` ou `YYYY-MM-DD HH:mm:ss`.

Valeurs de `--lobby` : `private`, `!private`, `regular`, `@bankara`,
`bankara_challenge`, `bankara_open`, `xmatch`, `event`, `@splatfest`,
`splatfest_challenge`, `splatfest_open`.

## Réglages

Le bouton **Réglages**, à côté de « Quitter l'application », ouvre un écran qui les modifie et explique chaque seuil. On peut aussi éditer le fichier à la main. Dans les deux cas, les réglages ne s'appliquent qu'au prochain démarrage ; après un enregistrement, l'écran propose de redémarrer.

Les valeurs par défaut se règlent dans un fichier `settings.json`, à la racine du dépôt. Ce fichier est facultatif et ignoré par git, puisqu'il porte votre compte. `settings.exemple.json` en montre toutes les clés avec leur valeur par défaut. On ne recopie que ce qu'on veut changer :

```json
{
  "utilisateur": "Bloup",
  "typesDeSession": ["intra", "scrim", "compet", "open", "tournoi", "autre"],
  "sectionsParDefaut": ["courbe", "role"],
  "enteteParDefaut": true,
  "seuils": { "medaillesCitees": 6 },
  "objectifsParArme": { "nzap85": { "mortsMax": 5, "speciauxMin": 6 } }
}
```

| Clé | Rôle |
|---|---|
| `utilisateur` | Compte stat.ink interrogé par défaut (`--user`, champ « Compte »). |
| `typesDeSession` | Types proposés par `--type` et par les menus, dans l'ordre voulu. Minuscules, chiffres et tirets uniquement. |
| `sectionsParDefaut` | Sections cochées à l'ouverture d'une fiche, et prises par défaut par `npm run report`. |
| `enteteParDefaut` | Coche d'office la case « compte rendu en tête de la planche ». |
| `dossiers` | `sessions`, `planches` et `pictos`. |
| `seuils` | Les seuils de rédaction du compte rendu (voir `src/report/seuils.ts`). Les nombres de manches, secondes et médailles sont des entiers d'au moins 1. `partDeSessionReguliere` et `baisseDeRegimeRelative` sont des parts comprises entre 0 (exclu) et 1. |
| `sauvegarde` | `automatique` (vrai par défaut) : copie après chaque modification et au démarrage. `dossier` : destination, vide pour `Mon Drive\Splatoon Statistics`. Voir « Sauvegarde et restauration ». |
| `veille` | `commande` : ce que lance le bouton « Lancer la veille s3s », dans un shell bash de connexion (`s3s-sync -r -M 60` par défaut). `distribution` : distribution WSL visée depuis Windows, vide pour celle par défaut. `auDemarrage` : lancée à l'ouverture. `heureDeDemarrage` (`HH:MM`, vide : jamais) : lancée chaque jour à cette heure. `arretApresMinutes` (0 : jamais) : arrêtée après ce temps sans partie. |
| `notifications` | Notifications du système : partie envoyée (fenêtre en arrière-plan), envoi raté, série terminée, veille arrêtée. Vrai par défaut. |
| `discord` | `webhook` : adresse d'un webhook Discord (`https://discord.com/api/webhooks/...`). Rempli, la fiche propose **Envoyer sur Discord** : le compte rendu (coupé en messages de 2 000 caractères, blocs de code refermés) puis la dernière planche fabriquée. Aucune mention n'est déclenchée. |
| `club` | `comptes` : pseudos stat.ink du club (12 au plus), comparés dans l'onglet Statistiques. |
| `navigateur` | Programme qui ouvre les liens stat.ink, au lieu du navigateur du système. Un chemin Windows (`C:\...\firefox.exe`) est accepté sous WSL et traduit vers `/mnt/c/...`. Vide par défaut. |
| `objectifsParArme` | Mes objectifs par arme, par clé stat.ink (`nzap85`) : `mortsMax` et/ou `speciauxMin`, entiers positifs ou nuls. Jugés manche par manche, sur les seules manches jouées avec l'arme. Une manche écourtée (un KO) est jugée au prorata du temps joué sur une manche entière (5 minutes, 3 en guerre de territoire), morts arrondies vers le bas et spéciaux vers le haut ; une prolongation ne remonte pas les objectifs ; une manche de moins d'une minute n'est pas jugée. Le bulletin de rôle et l'en-tête comptent les manches tenues, et les cartes de la planche marquent mes morts et spéciaux en jaune (tenu) ou en rose souligné (manqué), avec l'objectif ajusté à côté sur une manche écourtée.

La lecture est stricte : une clé inconnue ou une valeur invalide arrête le programme avec un message qui la nomme, plutôt que d'être ignorée en silence. Retirer un type de la liste n'empêche pas de relire les sessions déjà enregistrées sous ce type. La variable `SPLATOON_SETTINGS` désigne un autre fichier ; vide, elle désactive la lecture (c'est ce que font les tests).

## Fichier de session produit

```json
{
  "source": "stat.ink",
  "user": "Gloup",
  "name": "Scrim contre Les Corsaires",
  "type": "scrim",
  "fetchedAt": "2026-08-19T17:26:00.000Z",
  "window": { "from": "2026-08-04T19:00:00.000Z", "to": "2026-08-04T21:59:00.000Z" },
  "filters": { "lobby": "private" },
  "battleCount": 13,
  "battles": [ /* objets stat.ink bruts, du plus ancien au plus récent */ ]
}
```

> `name` et `type` sont absents du fichier quand ils n'ont pas été fournis. Le
> nom de fichier, lui, ne dépend que du compte et de la fenêtre : relancer la
> même fenêtre vise le même fichier.
>
> Ce fichier est alors **complété, pas écrasé** (`completeLaSession` dans
> `src/store.ts`), que la récupération vienne de l'application ou de la ligne de
> commande. Les manches sont réunies par `uuid`, et une manche déjà connue prend sa
> version la plus récente. Un nom ou un type fourni remplace l'ancien ; sinon, comme
> pour l'objectif, le ressenti et les équipes, la valeur déjà enregistrée reste.
> Si les filtres ont changé (`--lobby`), les manches récupérées remplacent les
> anciennes au lieu de s'y ajouter. Un fichier illisible au même emplacement bloque
> l'écriture au lieu d'être écrasé.

Les matchs sont réordonnés chronologiquement mais leur contenu n'est **pas
modifié** : tout champ que stat.ink ajoutera à l'avenir traversera intact.

Chaque match contient les **8 joueurs** — pseudo, splashtag, arme complète (avec
sub et spécial), K/A/D, spéciaux utilisés, encre, déconnexion, et les trois pièces
d'équipement avec toutes leurs capacités. Un seul compte suffit donc pour
reconstituer une session entière.

`data/` est ignoré par git : les données de matchs ne sont pas versionnées.

À côté des sessions, `.resumes.json` garde le résumé de chacune (nom, bilan,
équipes), pour que la liste de gauche ne relise pas toute l'archive à chaque
affichage. Il est valable tant qu'un fichier garde sa taille et sa date de
modification. On peut le supprimer sans risque : il se reconstruit au prochain
affichage.

## Ce qu'il faut savoir sur l'API stat.ink

Trois particularités vérifiées en direct, toutes traitées dans le code :

1. **Un User-Agent de navigateur est obligatoire.** Cloudflare renvoie `403`
   sinon (`src/config.ts`).
2. **`f[term_from]` / `f[term_to]` sont interprétés dans le fuseau du profil
   consulté**, pas en UTC, et le format court `YYYY-MM-DD` est silencieusement
   ignoré. Le code interroge donc une fenêtre élargie de ±24 h puis filtre au
   epoch près en local (`src/window.ts`, `src/fetchSession.ts`).
3. **`page=N` trop grand renvoie la dernière page**, pas une liste vide. La
   pagination s'arrête donc quand une page n'apporte aucun `uuid` nouveau
   (`src/fetchSession.ts`), jamais sur « page vide » seule.

## Développement

```bash
npm test                          # tests unitaires, hors-ligne
npm run test:pilote               # tests du pilote de s3s (Python)
STATINK_INTEGRATION=1 npm test    # + 3 tests contre le vrai stat.ink
npm run typecheck                 # le noyau, puis la fenêtre (tsconfig.renderer.json)
```

La fenêtre n'est pas transpilée, mais elle est vérifiée : `tsconfig.renderer.json`
passe ses modules `.js` au vérificateur, avec le DOM, à partir de leurs annotations
JSDoc. `src/electron/renderer/api.d.ts` leur donne le type du pont
(`SplatoonApi`, dans `ipcChannels.ts`) : une méthode appelée par la fenêtre mais
absente du contrat, ou un champ mal nommé dans une réponse, y devient une erreur.

`tests/fixtures/battles-page1.json` est un extrait **réel** de `index.json`.
`tests/fixture.test.ts` vérifie contre lui les hypothèses du code sur le payload :
si ce test casse, c'est stat.ink qui a changé.

Seuls les **pseudos y ont été remplacés** — `name`, `number` et `splashtag_title`
des autres joueurs, par des valeurs factices stables d'un match à l'autre. Le
fichier est versionné, et les personnes qui y figuraient, dont des inconnus croisés
en match public, n'ont pas à se retrouver dans un dépôt. Tout le reste est intact :
structure, types et valeurs dont le code dépend.

### Structure

| Fichier | Rôle |
|---|---|
| `src/config.ts` | Constantes : origine, User-Agent, valeurs par défaut |
| `src/window.ts` | Fenêtre de session : parsing local, élargissement, filtrage epoch |
| `src/statink/types.ts` | Types du payload brut |
| `src/statink/url.ts` | Construction de l'URL et des filtres `f[...]` |
| `src/statink/client.ts` | HTTP : User-Agent, reprises, messages d'erreur |
| `src/fetchSession.ts` | Pagination, conditions d'arrêt, déduplication, tri |
| `src/sessionMeta.ts` | Nom et type de session : liste fermée, validation, dialogue |
| `src/sessionList.ts` | Inventaire des sessions écrites, résumé et bilan, index des résumés |
| `src/libelles.fr.ts` | Modes, cartes, résultats et médailles en français |
| `src/armes.fr.ts` | Les 172 armes en français, par clé stat.ink |
| `src/abilites.fr.ts` | Les 26 capacités d'équipement en français |
| `src/medailles.fr.ts` | Les 55 médailles de fin de match en français |
| `src/battleRows.ts` | Vue allégée d'un match : ce que la fenêtre affiche, traduit |
| `src/battleDetail.ts` | Détail d'une manche, à la demande |
| `src/lienExterne.ts` | Ce qu'on accepte d'ouvrir, et si la machine sait le faire |
| `src/veille.ts` | Veille s3s : commandes de lancement et d'arrêt, lecture des événements du pilote |
| `src/notePerf.ts` | Note de performance selon l'arme (méthode Splatelo) ; facteurs lus et gardés par `src/electron/facteursHandler.ts` |
| `src/historique.ts` | Historique des parties envoyées : base SQLite (`node:sqlite`), fusion veille + stat.ink par `uuid`, Salmon Run, filtres |
| `src/statistiques.ts` | Statistiques calculées sur l'historique, note de performance dans le temps (module pur) |
| `src/serie.ts` | Résumé de la dernière série et alerte de fatigue (module pur) |
| `src/rotation.ts` | Rotation en cours, lue sur splatoon3.ink, et mon bilan sur chaque stage |
| `src/exportCsv.ts` | L'historique en CSV pour Excel |
| `src/discord.ts` | Envoi du compte rendu et de la planche sur un webhook Discord |
| `outils/s3s_pilote.py` | Pilote de s3s : événements JSON pour la veille, vérification immédiate |
| `src/wsl.ts` | Détection de WSL et conversion de chemin, pures et testables |
| `src/revelePlanche.ts` | Si `explorer.exe` est atteignable, pour révéler la planche sous WSL |
| `src/report/analyse.ts` | Réduit une session en chiffres. Ne rédige rien |
| `src/report/format.ts` | Mise en forme partagée : tableaux, ratios, désignation des joueurs |
| `src/report/seuils.ts` | Où passe la frontière entre un fait et du bruit |
| `src/report/sections/` | Les quatre rédacteurs, un par section |
| `src/report/index.ts` | Assemble le document Markdown |
| `src/report/planche.ts` | Planche de manches en HTML, pure et testée sans navigateur |
| `src/reportCli.ts` | `npm run report` : le même document sur la sortie standard |
| `src/bilanDesMaps.ts` | Mon bilan par map et par mode, et les points à travailler |
| `src/notesDesMaps.ts` | Notes de stratégie par map et par mode, dans `notes-maps.json` |
| `src/sauvegarde.ts` | Copie additive vers Google Drive, regroupée après chaque écriture |
| `src/store.ts` | Écriture du fichier de session, et complétion d'une session déjà écrite |
| `src/cli.ts` | Arguments, câblage, récapitulatif console |
| `src/lanceApp.ts` | Lance Electron en processus fils, avec `--use-angle=swiftshader` sous WSL |
| `src/electron/main.ts` | Fenêtre et câblage IPC. Aucune logique métier |
| `src/electron/preload.cts` | Pont vers la fenêtre. Autonome : le bac à sable ne résout aucun module local |
| `src/electron/sessionFetchHandler.ts` | Récupération pilotée par le formulaire, sans Electron |
| `src/electron/plancheHandler.ts` | Fabrique la planche : capture injectée, testable sans Chromium. Reprise jusqu'à 5 fois |
| `src/electron/veilleHandler.ts` | Fait tourner la veille s3s : un processus, lancé et arrêté à la demande |
| `src/electron/historiqueHandler.ts` | Historique des parties : la veille y entre, stat.ink y est relu (ou lu en entier), le détail y est pris |
| `src/electron/statistiquesHandler.ts` | Statistiques selon les filtres (période, type de partie, mode, stage, arme), rotation et club, avec cache |
| `src/electron/automatismes.ts` | Fin de série, arrêt de la veille après inactivité, démarrage à heure fixe |
| `src/electron/planchePhotographe.ts` | Capture Electron réelle : fenêtre hors écran, presse-papier |
| `src/electron/renderer/` | La fenêtre : HTML, CSS, JavaScript simple, non transpilé mais vérifié |
| `src/electron/renderer/renderer.js` | Point d'entrée : charge les modules, habille la fenêtre, remplit les listes |
| `src/electron/renderer/elements.js` | Éléments du document, typés une fois, et bandeaux de message |
| `src/electron/renderer/etat.js` | État partagé par les modules, et bascule entre les vues |
| `src/electron/renderer/recuperation.js` | Formulaire de récupération et aperçu |
| `src/electron/renderer/liste.js` | Colonne des sessions |
| `src/electron/renderer/fiche.js` | Fiche d'une session : enregistrer, compléter, supprimer |
| `src/electron/renderer/manche.js` | Détail d'une manche |
| `src/electron/renderer/compteRendu.js` | Compte rendu et planche |
| `src/electron/renderer/reglages.js` | Écran des réglages |
| `src/electron/renderer/veille.js` | Bouton et suivi de la veille s3s |
| `src/electron/renderer/onglets.js` | Onglets « Nouvelle session », « Parties envoyées » (ouvert au lancement), « Statistiques », « Armes » et « Maps » |
| `src/electron/renderer/serie.js` | Résumé de la dernière série et bandeau de fatigue, dans « Parties envoyées » |
| `src/electron/renderer/statistiques.js` | Onglet « Statistiques » : cartes, grille, courbes, rotation, club |
| `src/electron/renderer/armes.js` | Critères de performance de Splatelo, arme par arme |
| `src/electron/renderer/maps.js` | Onglet « Maps » : grille et fiche d'une map |
| `src/electron/renderer/preparation.js` | Préparation d'une compétition et tirage au sort (`tirage.js`, partie pure testée) |
| `src/electron/renderer/mapsDonnees.js` | Ce que partagent ces vues : maps, bilans, notes, rotation |
| `src/electron/renderer/envois.js` | Parties envoyées (l'historique), jour par jour, dépliables sur leurs statistiques |
| `src/electron/renderer/markdown.js` | Rendu de l'aperçu. Moitié pure testée, DOM sans `innerHTML` |

Le noyau ignore laquelle des deux façades l'appelle. Les modules `src/electron/`
qui orchestrent — `plancheHandler.ts` compris — n'importent pas `electron` : ils
se testent hors-ligne comme le reste. `planchePhotographe.ts` assume l'exception :
seul fichier à porter à la fois de la logique et l'API d'`electron`
(`app`, `BrowserWindow`...), il ne se teste donc pas en unitaire et se vérifie à
l'œil. `src/lanceApp.ts` importe `electron` lui aussi, mais seulement pour le
chemin du binaire qu'il lance en processus fils : il ne s'exécute jamais dans le
processus Electron, et reste donc à part du reste du noyau sans le rejoindre.
