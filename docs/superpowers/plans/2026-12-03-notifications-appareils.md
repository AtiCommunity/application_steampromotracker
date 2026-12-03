# Notifications par appareil : plan d'exécution

**Conception :** `docs/superpowers/specs/2026-12-03-notifications-appareils-design.md`. Branche `feat/appareils-notifications`. Aucun appel à Steam ; tests avec fausses réponses.

- [ ] **1. Migration 002** et tests serveur (`push.db.test.ts`) : nom, `last_seen_at`, `enabled`, `refresh`.
- [ ] **2. Routes** `GET /api/push/devices`, `PATCH /api/push/devices/:id` ; types dans `server/src/api.ts`.
- [ ] **3. Résumés** : `digest.ts` ignore les appareils désactivés (test dans `digest.db.test.ts`).
- [ ] **4. Web, appareil** : nom d'appareil, `sync` en mode `refresh`, réabonnement silencieux si l'autorisation est accordée.
- [ ] **5. Web, bandeau** de proposition à la connexion, mémorisation de « Plus tard ».
- [ ] **6. Web, liste** des appareils dans Paramètres (état, bouton activer/désactiver).
- [ ] **7. Textes fr/en, `docs/serveur.md`** (essais sur vrais appareils), vérifications (`npm test`, `npm run test:all`, `npm run typecheck`, build web).
