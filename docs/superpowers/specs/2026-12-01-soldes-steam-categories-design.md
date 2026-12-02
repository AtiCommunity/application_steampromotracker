# Conception : l'écran de la semaine par catégories

Complète `2026-11-30-soldes-steam-web-design.md`, qui reste valable pour le reste. Demande d'Antoine Robin du 2026-12-01. Statut : **validé le 2026-12-01**. Les points marqués « (proposition) » sont des choix de Claude, modifiables.

## Intention

La semaine est aujourd'hui une seule grille. Elle doit se parcourir par catégories, un peu comme la boutique Steam, avec une meilleure organisation de l'écran, sans copier Steam.

**Objectifs**

- Quatre catégories : Pour vous, Mieux notés, Grosses remises, Nouveautés.
- Un accueil qui les montre ensemble, et une vue détaillée par catégorie pour comparer.
- « Mieux notés » et « Grosses remises » font découvrir des jeux au-delà des goûts : ils sont choisis parmi toutes les promos lues.

**Hors champ :** catégories par genre, réglage pour changer de disposition, notifications (étape 4).

**À éviter :** perdre la recherche, les filtres ou la lecture hors connexion ; présenter les catégories d'une ancienne semaine comme tirées de toutes les promos.

## Approches

| Question | Options | Choix |
| --- | --- | --- |
| Jeux des catégories | A : regrouper les 50 jeux actuels (affichage seul, découverte limitée). B : choisir dans toutes les promos (serveur et base à modifier) | **B** pour les nouvelles collectes, **A** pour les semaines passées |
| Écran | Tout sur une page. Une catégorie à la fois. Un réglage entre les deux (deux écrans à entretenir). Les deux réunis par des onglets | **Réunis par des onglets** |

## Les catégories

Toutes gardent les règles actuelles : jeux seuls, remise au moins égale au seuil du compte, jeux possédés exclus, prix du pays du compte. Un jeu peut figurer dans plusieurs catégories.

| Catégorie | Jeux et ordre | Taille par collecte |
| --- | --- | --- |
| Pour vous | La sélection actuelle, inchangée (goûts puis avis) | 50 au plus |
| Mieux notés | Note qui tient compte du pourcentage positif et du nombre d'avis (calcul déjà utilisé par le classement) | 30 au plus (proposition) |
| Grosses remises | Remise décroissante, puis la même note. Seulement les jeux avec au moins 50 avis, dont 70 % positifs ou plus, pour écarter les jeux à -95 % sans avis (proposition) | 30 au plus (proposition) |
| Nouveautés | Jeux marqués « Nouveau » par au moins une collecte de la semaine, « Pour vous » d'abord (proposition) | Pas de limite propre |

- « Nouveau » garde son sens : absent de la collecte réussie précédente, toutes catégories confondues. Il ne signifie pas que la promo vient de commencer sur Steam.
- Le badge d'un jeu et la catégorie Nouveautés restent acquis jusqu'à la fin de la semaine. Aujourd'hui, le badge disparaît dès la collecte suivante (proposition).
- **Première collecte après la mise à jour :** les jeux qui n'entrent que par les deux nouveaux classements ne sont pas marqués « Nouveau », sinon ils le seraient presque tous.
- Les futures alertes (étape 4) ne porteront que sur les nouveautés de « Pour vous » (proposition).
- **Sur la semaine :** un jeu appartient à une catégorie s'il y est entré lors d'au moins une collecte. Mieux notés et Grosses remises sont ordonnés d'après le dernier relevé de chaque jeu, promos terminées à la fin ; ils peuvent donc dépasser 30 jeux. Pour vous garde son ordre actuel.
- **Semaines sans classement enregistré :** Mieux notés et Grosses remises sont formés à partir des seuls jeux gardés, avec les mêmes règles. L'écran le dit : « Classé parmi les jeux enregistrés cette semaine-là. » La semaine de la mise à jour utilise les nouveaux classements dès qu'une collecte les a enregistrés.
- L'historique compte les jeux distincts de la semaine, toutes catégories confondues.

## L'écran

Onglets : **Accueil, Pour vous, Mieux notés, Remises, Nouveautés**. L'onglet « Tous les jeux » des maquettes est retiré.

**Accueil**

| Section | Présentation | Jeux montrés (proposition) |
| --- | --- | --- |
| Pour vous | Un jeu en grand, les autres à côté ; en dessous sur téléphone | 1 + 5 |
| Mieux notés | Classement numéroté, pourcentage et nombre d'avis (pourcentage seul sur téléphone) | 5, et 3 sur téléphone |
| Grosses remises | Liste, réduction en grand | 5, et 3 sur téléphone |
| Nouveautés | Rangée de cartes | 4 sur PC, défilement sur téléphone |

- Chaque section a « Tout voir », qui ouvre son onglet.
- Une section vide n'est pas affichée. L'onglet vide explique pourquoi il l'est.
- Les promos terminées ne sont pas mises en avant sur l'accueil (proposition).
- Pas de recherche ni de filtres sur l'accueil.

**Onglets de catégorie**

- Liste en lignes compactes, avec recherche, tri et les filtres actuels. Le tri de départ est « l'ordre de la catégorie ». « Nouveaux seulement » est absent de l'onglet Nouveautés. Le tri par prix reste désactivé quand les devises sont mélangées.
- Recherche et filtres portent sur la catégorie ouverte.
- Grand écran (à partir de 1100 px) : un aperçu reste à droite. Il montre le premier jeu de la liste, puis le jeu choisi.
- En dessous : la fiche actuelle (panneau, puis plein écran sur téléphone). Depuis l'accueil, la fiche actuelle sert à toutes les tailles.

**Navigation et accessibilité**

- Chaque onglet a sa propre adresse : retour du navigateur, rechargement et partage d'un onglet fonctionnent, comme pour une semaine passée. Les adresses actuelles ouvrent l'accueil.
- Les onglets défilent horizontalement si la place manque ; la page, elle, ne défile jamais horizontalement.
- Tout est utilisable au clavier, l'onglet actif est annoncé, et en quittant une fiche le focus revient au jeu ouvert, même s'il figure dans deux sections.
- Le bouton « Fermer » garde son écart avec le visuel.

## Contraintes

- Aucun appel supplémentaire à Steam pour former les catégories : elles viennent des promos et des avis déjà lus. La vérification des promos terminées porte sur plus de jeux ; la durée de collecte est à comparer avec les 30,4 s relevées au premier essai.
- La base change. La migration conserve tout l'historique. La classification d'une collecte ancienne n'est pas inventée : sa sélection reste « Pour vous ».
- La mise à jour demande une sauvegarde de la base avant, et le guide doit indiquer comment revenir à la version précédente. Le retour doit être essayé sur une base migrée.
- Données déjà gardées sur un appareil dans l'ancien format : elles restent lisibles hors connexion, traitées comme une semaine sans classement. Une page restée ouverte de l'ancienne version continue de fonctionner avec le nouveau serveur.
- Inchangés : politique de contenu, textes en français et en anglais, isolation entre comptes, style actuel, mention « non affiliée à Valve », compatibilité entre navigateurs.

## Réussite

- Sur une nouvelle collecte, un jeu très bien noté mais hors des 50 « Pour vous » apparaît dans Mieux notés.
- Aucune catégorie ne contient un jeu possédé ou sous le seuil.
- Les semaines passées restent consultables, avec la mention sur leur classement.
- L'accueil et les onglets sont utilisables à 390, 640 et 1440 px de large, au clavier et hors connexion.

## Laissé au développeur

Structure de la base et de l'API, formes des adresses, composants, et dimensions exactes.

## Maquettes

https://claude.ai/artifact/5vcrtGx4j6qHucNkWNrYxT (jeux inventés ; A sert d'accueil, B d'onglet de catégorie).
