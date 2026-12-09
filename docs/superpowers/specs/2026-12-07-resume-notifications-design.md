# Résumé quotidien des notifications : conception courte

## Pourquoi

Antoine reçoit sur téléphone « un jeu est en promo » et rien d'autre. Il attend un résumé des promos qui peuvent lui plaire.
Cause dans le code : le résumé existe (`push/digest.ts`, `push/message.ts`) mais le texte n'est qu'une liste de noms suivie de « en promo », et les « goûts » sont éteints par défaut (`notify_taste = false`) et réduits aux 5 premiers jeux *nouveaux* (`collect/alerts.ts`).

## Objectifs

- Un seul message par jour, à l'heure du compte (heure de Paris), qui ressemble à un résumé : une ligne par rubrique, avec les remises.
- Les goûts passent en premier et ne dépendent plus de la nouveauté du jeu.

## Hors périmètre

- Alerte à l'entrée en promo d'un jeu (question ouverte, à traiter à part).
- Prix dans le message (la table `alerts` ne le garde pas ; une migration serait nécessaire).
- Opt-in par appareil : inchangé. Aucun changement de défaut pour les comptes existants.

## Approches

1. **Reformater le message seulement** (recommandée avec le point 2) : petit, sans migration.
2. **Élargir les goûts** : retirer le filtre « nouveau », garder le top 5 du classement ; une alerte par jeu et par semaine reste garantie par la table `alerts`.
3. Reconstruire un résumé complet avec prix : demande une migration et plus de tests ; reporté.

## Conception

Message (français ; équivalent anglais) :

```
Steam Promo Tracker
🎯 Pour vous : Hades −50 %, Celeste −75 %, +3
❤️ Liste de souhaits : Hollow Knight −40 %
⭐ Suivis : Portal 2 −90 %
```

- Une ligne par groupe non vide, dans l'ordre goûts, liste de souhaits, suivis ; 2 jeux nommés par ligne puis « +N ».
- Un jeu n'apparaît que dans le groupe le plus prioritaire (règle actuelle conservée, ordre changé : goûts d'abord).
- L'adresse ouverte au clic est celle de la première ligne.
- `digestMessage` reçoit les remises avec les noms ; `digest.ts` les lit déjà dans `alerts.discount_pct`.
- Tests unitaires sur `digestMessage` ; aucun appel à Steam.

## Notification de test

Le bouton de test existant (`TEST_MESSAGE` dans `push/message.ts`) envoie un exemple fictif au même format que le résumé, avec une dernière ligne qui dit que c'est un exemple (« Exemple fictif : ceci est une notification de test. » / « Fake example: this is a test notification. »). Les jeux cités sont inventés et la langue suit celle du compte. Adresse ouverte au clic : `/`.
