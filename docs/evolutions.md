# Évolutions envisagées

Pistes notées le 28/11/2026. ✅ = fait, ⏸ = pas fait (raison donnée).

## Statistiques sur l'historique

- ✅ Récupérer tout l'historique du compte (« Tout récupérer depuis stat.ink »).
- ✅ Onglet « Statistiques » : par mode, stage, arme, lobby ; période ce jour, 7/30/90 j, tout, ou entre deux dates et heures ; filtres regroupés derrière un bouton : type de partie (lobby, type de session, Salmon Run), mode, stage, arme.
- ✅ Tendance série après série (taux de victoire, morts).
- ✅ Grille mode × stage en couleurs.
- ✅ Fatigue : selon le rang dans la série et l'heure.
- ✅ Rotation en cours (splatoon3.ink) avec mon bilan sur chaque stage.
- ✅ Armes adverses face auxquelles je perds le plus.
- ✅ Ma place dans le lobby (moyennes face aux huit joueurs, rang dans l'équipe).
- ✅ KO, durée moyenne, parties serrées.
- ✅ Records et médailles.
- ✅ Salmon Run : réussite, œufs, par carte et par arme.
- ✅ Rang anarchie et puissance X dans le temps.
- ✅ Note de performance (méthode Splatelo) série après série, par arme et par mode.

## Parties envoyées et veille

- ✅ Mes chiffres sur chaque ligne ; score, enjeu, et statistiques de chaque joueur dans une partie dépliée.
- ✅ Note de performance selon l'arme, et onglet « Armes » avec les critères de Splatelo.
- ✅ Résumé de fin de série, comparé aux 30 jours d'avant.
- ✅ Alerte de fatigue (règle calibrée sur l'historique, voir `src/serie.ts`).
- ✅ Fin de série détectée (30 min) : notification et invitation au compte rendu.
- ✅ « Renvoyer » sur une partie en échec (relance la veille, dont le rattrapage renvoie).
- ✅ Notifications Windows : partie envoyée, échec, série terminée, veille arrêtée.
- ✅ Série de victoires/défaites en cours dans le bilan.
- ✅ Filtres : mode, résultat, jour, échecs.
- ✅ Démarrage de la veille à heure fixe, arrêt après inactivité.
  ⏸ « À l'ouverture de Splatoon » : le jeu tourne sur la Switch, l'application ne peut pas le voir.

## Club et équipe

- ✅ Coéquipiers fréquents (3 parties au moins ensemble).
- ✅ Bilan contre chaque équipe adverse nommée dans les sessions.
- ✅ Comptes stat.ink du club comparés (réglage `club.comptes`).
- ✅ Compte rendu envoyé sur Discord par webhook.

## Compte rendu et planche

- ✅ Section « Progression » : comparaison avec la session précédente du même type.
- ✅ Objectifs vérifiés : déjà faits par les objectifs par arme ; suivis série après série dans les statistiques.
- ✅ Planche envoyée sur Discord avec le compte rendu.
- ⏸ Courbe du compte rendu en image : la planche avec « compte rendu en tête » en tient lieu.

## Objectifs et progression

- ✅ Objectifs par arme suivis de série en série.
- ✅ Ressenti saisi rapproché du résultat de la session.

## Maps

- ✅ Bilan par map et par mode, notes de stratégie, préparation de compétition, tirage au sort, rotation en cours.
- ⏸ Plan annotable (flèches, positions) à envoyer sur Discord : écarté pour l'instant.

## Technique

- ✅ `historique.sqlite` copié par la sauvegarde.
- ✅ Export CSV de l'historique.
- ✅ Requêtes stat.ink bornées à 30 s et reprises sur coupure (la relecture pouvait rester bloquée).
- ⏸ Mise à jour depuis l'application : il faudrait publier les versions quelque part
  (GitHub Releases par exemple) ; le déploiement se fait aujourd'hui par `npm run app:deploy` depuis WSL.
