# La remise minimale filtre l'affichage

Validé le 2026-12-01 (« go »). **Remplacé le même jour par `2026-12-01-soldes-steam-filtre-remise-design.md`** : le réglage n'est plus dans les paramètres et la collecte part toujours de 50 %. Remplace, pour la remise minimale seulement, la règle « le changement s'applique aux collectes suivantes sans modifier l'historique » de la conception du 2026-11-30.

## Pourquoi

Le réglage paraissait sans effet : il ne servait qu'à la collecte (une par jour), et la semaine cumule toutes ses collectes, si bien que les jeux sous le nouveau seuil restaient jusqu'à la semaine suivante.

## Règles

- Le seuil actuel du compte filtre toutes les semaines affichées, historique compris : listes, catégories et nombre de jeux.
- Un jeu est jugé sur la remise de son dernier relevé de la semaine.
- Rien n'est effacé : rebaisser le seuil fait réapparaître les jeux.
- Une semaine dont tous les jeux sont masqués reste dans l'historique et l'explique, avec un lien vers les paramètres.
- La collecte garde sa règle : elle n'ajoute aucun jeu sous le seuil. Les jeux jamais collectés n'arrivent donc qu'à la collecte suivante.
- Le pays continue de ne valoir que pour les collectes suivantes.
- Hors connexion, une liste déjà gardée sur l'appareil ne change qu'après un rechargement avec le réseau.

## Approches

- **Filtrer à l'affichage (choisie)** : effet immédiat, aucun appel de plus à Steam ; la liste raccourcit jusqu'à la collecte suivante.
- Filtrer et relancer une collecte : liste complétée tout de suite, mais appels à Steam à chaque réglage et planification à modifier. Possible plus tard.
- Garder la règle et mieux l'expliquer : ne répond pas au besoin.

## Au réalisateur

Le filtre vit dans le serveur (routes des semaines) : tous les appareils d'un compte voient la même chose. Aucun changement de base.
