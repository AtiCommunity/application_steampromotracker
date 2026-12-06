# Serveur de test : données fictives — plan d'implémentation

> **Pour les exécutants :** `superpowers:executing-plans` (exécution directe, choix du projet).

**Objectif :** un mode démo (`DEMO_DATA=1`, test seulement) qui remplace Steam par des données fictives légères.
**Conception :** `docs/superpowers/specs/2026-12-06-serveur-test-donnees-fictives-design.md` (validée par Antoine : « go », noms de jeux fictifs, compte = son vrai compte Steam connecté avec bibliothèque et liste de souhaits fictives).

## Contraintes

Français partout ; aucun appel à Steam dans les tests ; aucune clé en dur ; production inchangée sans `DEMO_DATA` ; textes visibles dans `web/src/i18n/` (aucun texte web ajouté ici).

## Points de vigilance (tests)

- Régénération le même jour : idempotente, sans doublons ni fuite de lignes.
- Semaine qui change : l'ancienne semaine reste en historique.
- Données fictives dans une base de production, ou l'inverse : refus de démarrer.
- Pays à devise sans décimales (JPY) : prix cohérents avec `formatPrice` du web (centimes = yens × 100).

## Tâches

1. **Test web dépendant de la date** (`web/test/sheet.test.tsx`) : fixer la date du jour (`vi.setSystemTime`) pour que « Nouveau » ne soit pas remplacé par « Se termine bientôt ».
2. **Config et garde-fous** : `Config.demo`, `STEAM_SERVER_KEY` facultative en démo ; `demo/guard.ts` `checkDemoMarker(pool, demo)` (marqueur `settings.demo-data`).
3. **Générateur pur** `demo/data.ts` : `demoGames()`, `weekState(game, weekIndex, now)`, `priceOf(country, baseEur, pct)`, `DEMO_TAGS`. Tests : 120 jeux uniques, tous les cas présents, déterminisme, JPY.
4. **`demo/catalog.ts`** : `DemoCatalog.ensure(country)` + `prepareAll()` ; `CatalogSource` (interface) remplace `CatalogCollector` dans `ClassifyDeps`. Tests base : idempotence, historique 11 semaines, « Nouveau », terminées, volume.
5. **`demo/account.ts`** + `classify.ts` : `AccountSource` optionnelle dans `ClassifyDeps` (`library`, `wishlist`). Test base : un compte reçoit un classement, sans Steam (`NoSteam` lève partout).
6. **Branchement** : `main.ts` (démo → `NoSteam`, `DemoCatalog`, `AccountSource`, préparation de tous les pays, planificateur), `demo/routes.ts` (`/demo/cover/:appid.svg`, `app.ts`).
7. **Déploiement et documentation** : `compose.test.yaml` (`DEMO_DATA`, clé factice), test de déploiement, `docs/serveur.md` (« Données fictives du test », étapes, retour au vrai catalogue), `CLAUDE.md` (État).
