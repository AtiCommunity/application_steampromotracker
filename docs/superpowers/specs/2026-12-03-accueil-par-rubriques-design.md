# Accueil par rubriques — conception

Validée par Antoine le 2026-12-03 (maquette : https://claude.ai/artifact/V3HLG4Fu4z8QcLfPMf66cZ).

## Pourquoi

Huit liens dans la barre de navigation, c'est trop. Antoine veut voir toutes les rubriques d'un coup d'œil sur l'accueil, et ne garder à part que « Tout », pour faire ses propres recherches.

## Objectifs

- L'accueil montre toutes les rubriques en sections : Pour vous (jeu phare + 5 jeux, comme aujourd'hui), Mieux notés, Grosses remises, À offrir, Mes envies, Suivis (5 jeux chacune) et Nouveautés (cartes, inchangées).
- Chaque section a « Tout voir », qui ouvre la liste complète de la rubrique comme avant : pagination, filtres, ordre propre à la rubrique.
- La barre de navigation ne garde que « Accueil » et « Tout ». Une rubrique ouverte n'est pas un onglet : elle a un lien « ← Accueil ».
- Une section sans jeu (Suivis, À offrir…) se réduit à son titre et une ligne d'explication (textes `category.no*` existants) ; Mes envies garde ses messages privé / non lue.
- Correction : dans Mieux notés, le rang suit la page (page 2 : 51, 52…).

## Hors périmètre

Adresses, filtres, tri, pagination et réglages ne changent pas. « Tout » est inchangé.

## Approches

1. **Retenue** : garder les pages de rubriques (adresse `?category=`), n'en retirer que les onglets ; l'accueil gagne trois sections. Le moins risqué : la liste, la pagination, le cache hors connexion et les tests existants servent tels quels.
2. Fusionner les rubriques dans « Tout » avec un filtre de rubrique : plus de code à refaire, et « Tout voir » perd l'ordre propre à chaque rubrique.

## Décisions de l'assistant (à corriger si besoin)

- `leads` du serveur gagne `gifts`, `wishlist`, `followed` (5 jeux chacun, promos en cours).
- Section vide : repliée en une ligne, jamais masquée (on sait ainsi où la trouver).
- L'ordre des sections : Pour vous, Mieux notés, Grosses remises, Nouveautés, À offrir, Mes envies, Suivis.
