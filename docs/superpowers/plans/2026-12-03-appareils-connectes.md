# Appareils connectés : plan d'exécution

**Conception :** `docs/superpowers/specs/2026-12-03-appareils-connectes-design.md`. Branche `feat/appareils-connectes`. Aucun appel à Steam.

- [ ] 1. Migration `003`, routes `/api/session/device` et `/api/sessions` (tests serveur).
- [ ] 2. Envoi : sessions expirées exclues, envoi parallèle, reprise par appareil (tests de `digest`).
- [ ] 3. Web : rubrique « Appareils connectés », nom envoyé à l'ouverture, ordre des rubriques, phrase de la clé.
- [ ] 4. Web : fenêtre d'aide par plateforme, remplaçant le bandeau ; lien dans Notifications.
- [ ] 5. e2e, `docs/serveur.md`, vérifications complètes.
