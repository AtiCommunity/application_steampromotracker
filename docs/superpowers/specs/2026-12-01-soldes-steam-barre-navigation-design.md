# Conception – Barre de navigation et identité « Steam Promo Tracker »

Date : 2026-12-01. Complète les deux conceptions précédentes ; pour la navigation et le nom, ce document fait foi.

## Intention

Il manque à l'application une barre en haut, avec un logo. Elle doit être identifiable sur tous les écrans. Le logo doit faire plus haut de gamme que l'icône actuelle.

## Choix de l'utilisateur

- Sur PC : **version 2**, une barre en haut puis une barre des catégories sur toute la largeur.
- Au téléphone : **version B**, tout en haut, sans barre en bas.
- Logo : **Prisme** (`2026-12-01-logo-prisme.svg`).
- Maquettes : https://claude.ai/artifact/DVs6M9Y1y7VjTpTy4kQxpA

## Approches

| Où | Possibilité | Ce qu'elle échange | Retenue |
|---|---|---|---|
| PC | 1 : une barre, catégories dans la page | Plus sobre, moins de changements | non |
| PC | 2 : barre, puis barre des catégories | Plus proche d'une boutique ; plus de hauteur occupée | **oui** |
| Téléphone | A : logo en haut, navigation en bas | À portée du pouce | non |
| Téléphone | B : tout en haut | Une seule zone de navigation ; plus loin du pouce, haut plus chargé | **oui** |

## Ce qui change à l'écran

**Dès 700 px de large**
- La colonne de gauche disparaît. La barre du haut porte le logo et le nom, puis Semaine, Historique et Paramètres.
- Sur l'écran Semaine, une seconde barre sur toute la largeur porte les catégories, au-dessus du titre de la semaine. Elle n'existe pas sur les autres écrans.
- Le contenu et l'intérieur des barres sont centrés sur 1200 px au plus.

**Sous 700 px**
- En haut : le logo et le nom, puis une rangée Semaine, Historique, Paramètres sur toute la largeur. La barre du bas disparaît.
- Les catégories restent dans la page, sous le titre, comme sur la maquette B.

**Partout**
- La mention « non affiliée à Valve » passe en bas de page, visible à toutes les largeurs.
- L'écran de connexion et celui « serveur injoignable » montrent le logo et le nom.

## Défilement (mes choix, à corriger si besoin)

- Dès 700 px : la barre du haut défile avec la page ; **la barre des catégories reste visible**.
- Au téléphone : le logo défile ; **la rangée Semaine, Historique, Paramètres reste visible**, puisque la barre du bas, toujours visible, disparaît.
- Les éléments fixés (aperçu, fiche d'un jeu et son bouton de retour) ne passent jamais sous une barre. Un élément atteint au clavier non plus.

## Logo et nom

- Dessin original ; aucun élément du logo, de la police ou des images de Valve.
- Le logo et le nom forment un lien vers l'accueil de la semaine en cours. Son nom accessible est « Steam Promo Tracker ».
- Icônes refaites avec le Prisme : onglet, application installée (192 et 512 px), écran d'accueil Apple (fond opaque).
- « Steam Promo Tracker » remplace « Soldes Steam » partout où l'utilisateur le lit : application (français et anglais), onglet, installation, notifications, page sans JavaScript, guide. Nom court : « Promo Tracker ».
- **Ne changent pas :** noms des dossiers, paquets, base de données, volumes Docker, adresses, clés enregistrées sur l'appareil. Les renommer risquerait de faire paraître la base ou la session vides.
- Une application déjà installée peut mettre du temps à changer de nom et d'icône, ou demander une réinstallation, selon l'appareil. Le guide le dit.

## Ne change pas

Les catégories, leurs adresses, le bouton retour, la fiche, l'aperçu, la consultation hors connexion, les notifications, la politique de contenu (le logo est un fichier du site ; aucun style en ligne), le serveur hormis le titre des notifications.

## Contraintes et vérification

- Jamais de défilement horizontal de la page, dès 320 px. Au téléphone, le nom et les trois liens tiennent sans coupure, en français et en anglais.
- Zones à toucher d'au moins 44 px ; page courante signalée autrement que par la couleur seule, et aux lecteurs d'écran.
- Encoche et barres système respectées en haut et en bas.
- Essais dans l'atelier avec Chrome et une fausse API, captures à plusieurs largeurs. Firefox, WebKit et vrais appareils restent à essayer.

## Hors périmètre

Recherche ou compte dans la barre, thème clair, autres écrans redessinés. Aucune recherche de marques existantes pour le nom ou le logo ; à faire avant d'ouvrir au public.

## Branche

`feat/barre-navigation`, partie de `feat/categories-semaine`. Cette dernière ne change pas : vos essais des catégories sur le VPS restent les mêmes.

## Laissé au développeur

Dimensions exactes, découpage des composants, seuils de mise en page à réajuster après la disparition de la colonne, lien « aller au contenu » si utile.
