# « Pour vous » : les envies du moment (conception)

Complète `2026-12-02-soldes-steam-catalogue-partage-design.md` (classement par les goûts).

## Pourquoi
Aujourd'hui « Pour vous » ne regarde que la bibliothèque (temps de jeu cumulé × rareté des tags). Il décrit le passé, pas l'envie du moment : quelqu'un qui possède peu de jeux incrémentaux mais en cherche beaucoup en ce moment n'en voit presque jamais (demande d'Antoine, 2026-12-07).

## Objectifs
- Faire monter les tags que l'utilisateur recherche maintenant, même rares dans sa bibliothèque.
- Rester explicable et corrigeable : les tags détectés sont visibles dans les Réglages, retirables et épinglables.
- Collecte d'activité minimale, par compte, supprimée avec le compte.

## Hors objectifs
Pas de suivi des fiches ouvertes ni des clics (piste ultérieure) ; pas de filtrage collaboratif entre comptes ; pas de texte généré.

## Approches étudiées (choix d'Antoine : « je te laisse choisir » → 3)
1. Signaux explicites seuls (♥, souhaits) : simple mais dépend de gestes volontaires.
2. Récence seule (jeux joués récemment, activité) : s'adapte mais bruité, plus de données.
3. **Retenue** : goûts de fond réduits + envies récentes qui s'estompent + tags détectés et épinglés visibles.

## Conception
Score d'un jeu = `0,35 × fond + 0,5 × envies + 0,15 × avis` (parts à régler à l'usage ; sans envie détectée : 0,85 fond + 0,15 avis, proche de l'actuel).

- **Fond** : inchangé (`tagWeights`), temps joué en log × rareté.
- **Envies** : poids de 0 à 1 par tag, somme de signaux datés, chacun × `0,5^(âge / demi-vie)` :
  - jeux joués ces 2 dernières semaines (`playtime_2weeks` de Steam, à lire dans `steam/library.ts`) : fort ;
  - jeux ♥ suivis (`game_marks.created_at`) : fort, demi-vie 30 jours ;
  - liste de souhaits actuelle : moyen, sans date (Steam ne la donne pas), constant ;
  - tags utilisés comme filtre dans « Tout » : moyen, demi-vie 14 jours (nouvelle table `account_interests(account_id, tag_id, weight, updated_at)`, au plus 40 lignes par compte, mise à jour par la route de liste quand `tags` est présent) ;
  - même rareté des tags que le fond.
- **Tags épinglés** (`account_pins`, au plus 10) : poids d'envie 1 ; **tags retirés** : poids 0 partout. Réglages : « Mes envies du moment » liste les 8 premiers tags détectés avec ✕ (retirer) et 📌 (épingler).
- `masquer` n'influence toujours pas le score. Les jeux possédés restent exclus.
- Migration `007_envies_du_moment.sql` (tables ci-dessus) ; `001` n'est plus repliée, la base 1.0 est en production.
- API : `GET /api/me/interests` (tags détectés + épinglés + retirés avec noms), `PUT/DELETE /api/me/interests/:tag` (pin | drop). Types dans `api.ts`.
- Recalcul : le classement existant (`collect/classify.ts`) lit ces signaux ; un épinglage ou retrait demande un nouveau classement du compte.

## Mode démo
La bibliothèque fictive reçoit peu d'incrémentaux ; avant/après montré sur le serveur de test (`DEMO_DATA=1`) en épinglant « Incrémental ».

## Reste au constructeur
Parts exactes, demi-vies, wording FR/EN, nom des tags (via `steam/tags.ts`). Tests sans Steam ; essai réel de `playtime_2weeks` par Antoine.
