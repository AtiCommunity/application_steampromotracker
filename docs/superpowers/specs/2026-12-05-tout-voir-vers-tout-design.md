# « Tout voir » ouvre Tout, réglé comme la rubrique

## Intention
Les liens « Tout voir » de l'accueil menaient à d'anciennes pages de catégorie. Antoine veut qu'ils ouvrent la page « Tout » avec les filtres existants orientés (tri, etc.), et que les filtres manquants soient créés.

## Approches
- A. Filtres combinables avec tris explicites « Pour vous » / « Mieux notés » : écartée (Antoine ne veut pas de tri explicite par rubrique).
- B. **Retenue** : réutiliser les tris actuels et ajouter un filtre « Afficher » (Tous, Nouveautés, À offrir, Suivis, Liste de souhaits, Bien notés).
- C. Simple redirection vers les anciennes pages : écartée (incohérente).

## Conception
- « Pour vous » → Tout, tri « Recommandé », qui suit désormais les goûts du compte (score `account_scores`, jeux sans score ensuite par remise).
- « Mieux notés » → Tout, tri « Avis » décroissant.
- « Grosses remises » → Tout, Afficher « Bien notés » (règle existante : assez d'avis et note minimale), trié par remise.
- Nouveautés, À offrir, Suivis, Liste de souhaits → Tout, Afficher du même nom.
- Adresse : `?categorie=tout&afficher=<rubrique>&tri=<tri>&sens=<asc|desc>`. Le filtre « Afficher » s'appuie sur les listes serveur existantes : aucun nouveau point d'accès.
- Les anciennes adresses `?categorie=<rubrique>` restent lisibles.

## Hors périmètre
Plusieurs « Afficher » à la fois ; changer l'accueil.
