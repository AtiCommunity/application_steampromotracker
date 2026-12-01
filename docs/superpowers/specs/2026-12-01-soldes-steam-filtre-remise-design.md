# La remise minimale devient un filtre des listes

Choix « C » du 2026-12-01 ; document à valider avant de coder. Remplace la conception « seuil d'affichage » du même jour, et, pour la remise minimale, les règles de la conception du 2026-11-30.

## Intention

La remise minimale est un filtre : elle se choisit là où l'on regarde et trie les jeux, pas dans les paramètres. Elle est enregistrée sur le compte, donc partagée entre les appareils.

## Règles

- Un seul filtre « Remise » pour toutes les listes : sur l'accueil de la semaine (sous le titre) et dans la barre de recherche de chaque catégorie, à côté du tri.
- Choix : 50, 60, 70, 75, 80 et 90 % « et plus ». 50 % montre tout. Une valeur déjà enregistrée hors de ces paliers (65, par exemple) reste proposée et choisie.
- Le choisir l'enregistre sur le compte, puis recharge la liste. Le filtre montre la valeur réellement appliquée à la liste affichée. Un autre appareil la reprend à son prochain chargement.
- Pendant l'enregistrement, le filtre est inactif. En cas d'échec, l'ancienne valeur reste et l'erreur s'affiche.
- Hors connexion, le filtre est inactif. Les listes gardées sur l'appareil restent telles qu'elles ont été reçues : une semaine non rechargée depuis un changement garde l'ancien tri.
- Le filtre reste visible quand il masque tout (accueil, catégorie vide ou recherche sans résultat), pour pouvoir le baisser. Le message le dit ; le lien vers les paramètres disparaît.
- « Effacer les filtres » ne touche pas à la remise : elle est enregistrée sur le compte, pas propre à la liste.
- L'historique compte les jeux selon la valeur enregistrée. Au-dessus de 50 %, une ligne le dit ; la valeur se change depuis les listes.
- Les paramètres perdent le champ « Remise minimale » ; leur texte d'introduction est mis à jour (français et anglais).
- La collecte ne dépend plus de ce réglage : elle part toujours de 50 %, pour tous les comptes. Le catalogue est déjà demandé à Steam à ce seuil.

## Conséquences

- Un compte réglé sur 75 % retrouve ce choix dans le filtre. Dès la collecte suivante, ses sélections sont faites à partir de 50 % : au filtre 75 %, « Pour vous » peut montrer moins de jeux qu'une collecte réglée à 75 %.
- Les classements « Mieux notés » et « Grosses remises » sont filtrés de la même façon, sans être complétés.
- Rien n'est effacé et la base ne change pas : la colonne du compte sert désormais au filtre. Un retour à une version précédente la relit.

## Non-buts

Pas de nouveau filtre de prix, pas de relance de collecte au changement, pas de filtre propre à un appareil.

## Approches

- A. Filtre pour toute la semaine, gardé sur l'appareil : immédiat et utilisable hors connexion, mais pas partagé entre appareils.
- B. Dans la barre des catégories seulement : le plus simple, mais ignoré par l'accueil.
- **C. Filtre pour toute la semaine, enregistré sur le compte (choisie)** : partagé et appliqué à l'historique ; inactif hors connexion et dépendant du serveur.

## Au réalisateur

Le serveur filtre déjà les routes des semaines : garder ce filtre et `PATCH /api/me` (50 à 100). Textes dans `web/src/i18n/`. À mettre à jour : README, CHANGELOG, `docs/serveur.md` (section 6), CLAUDE.md. Inclus dans la 1.0 (même Pull Request), pour ne pas publier un réglage retiré ensuite.
