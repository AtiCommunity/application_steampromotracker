# Filtres de « Tout » : refonte du panneau

**Statut : approuvé par Antoine (2026-12-05) : maquette C sur PC, maquette B sur téléphone.** Maquettes : `captures/filtres-tout/` des fichiers du projet.

## Pourquoi
Le bouton « Étiquettes » ouvre une grande liste qui s'étale d'un coup et pousse la page ; les filtres (recherche, Afficher, tri, sens, remise, prix, étiquettes) n'ont pas de logique commune. Antoine veut un seul widget bien rangé, dans l'esprit de la boutique Steam sans en copier les ressources.

## Décidé par Antoine
- PC : barre latérale à gauche, sections repliables (Afficher, Trier, Remise minimale, Prix maximum, Étiquettes), recherche en tête de la barre.
- Téléphone : bouton « Filtres (n) » sous la recherche, ouvrant une feuille qui monte du bas avec les mêmes sections et un bouton « Voir N jeux ».

## Mes choix (à corriger si besoin)
- Une seule composante `FilterPanel`, affichée en barre latérale dès 900 px, en feuille en dessous.
- Prix maximum : on garde le champ numérique actuel (validation et délai déjà testés), pas de curseur.
- Remise minimale : pastilles sur les paliers existants (réglage du compte, comportement « occupé » conservé).
- Étiquettes : recherche, choisies en tête, liste défilante de hauteur bornée ; trois au plus et « toutes les étiquettes » inchangés.
- « Effacer les filtres » remet Afficher sur « Tous », retire étiquettes et prix ; ni la remise (réglage du compte), ni la recherche, ni la lettre.
- Les lettres restent au-dessus de la liste. Le décompte du bouton = Afficher ≠ Tous + étiquettes + prix.
- Avec la barre latérale, l'aperçu à côté de la liste dans « Tout » demande plus de place : seuil relevé (1400 px) pour cette vue, la fiche s'ouvre sinon en panneau superposé ; à confirmer sur captures.

## Non-objectifs
Aucun changement du serveur, de l'API ni des paramètres d'adresse ; pas de nouveaux filtres.

## À tenir compte
PR #51 (Tout ouvert aux visiteurs : sans remise, tris et « Afficher » réduits) et PR #53 (lettres de largeur égale) touchent la même page : `FilterPanel` reçoit donc la liste des tris, des « Afficher » et la remise (nulle possible) en paramètres ; rebaser après leur fusion.
