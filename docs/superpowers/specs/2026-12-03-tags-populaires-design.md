# Tags populaires sur la fiche (conception courte)

## Pourquoi
Steam montre les étiquettes les plus votées par la communauté, pas toutes celles d'un jeu. La fiche en montrait jusqu'à 20.

## Données
`tagids` de Steam arrive trié du plus voté au moins voté (20 au plus), sans nombre de votes : l'ordre suffit, aucune collecte nouvelle, aucune migration.

## Conception
- Fiche : les `POPULAR_TAGS = 5` premières étiquettes, puis une pastille « + » (« − » une fois dépliée) pour voir les autres. Accessible : `button`, `aria-expanded`, libellés `game.tagsMore` / `game.tagsLess`.
- Listes et accueil : inchangés (`LIST_TAGS = 5`).
- Non-objectifs : seuil de votes, changement d'API ou de serveur.

## Approches
Seule voie sensée : tout se joue côté web. Un seuil de votes exigerait des données que Steam ne fournit pas ici.
