# Appareils connectés et aide aux notifications : conception

Complète `2026-12-03-notifications-appareils-design.md`. Validée par Antoine (« go », 2026-12-03).

## Intention
- Une rubrique **Appareils connectés** dans Paramètres : toutes les sessions ouvertes du compte, avec l'état des notifications de chacune, de quoi les désactiver ou réactiver, et **déconnecter** un appareil.
- Les notifications partent sur tous les appareils activés en même temps ; un échec d'un appareil ne perd plus son message.
- Une fenêtre d'aide, adaptée à la plateforme, remplace le bandeau d'activation.
- Paramètres réordonnés : Compte, Affichage, Notifications, Appareils connectés, Jeux masqués, Divers (clé d'API, installation), Zone sensible. La phrase sur le chiffrement de la clé est retirée.

## Hors périmètre
Alertes créées une seule fois par jour au classement de 5 h, alerte « goûts » étroite, heure de Paris pour tous, point d'accès de la liste de souhaits (en attente de la réponse de `curl` d'Antoine).

## Conception
- Migration `003` : `sessions.id` (identité), `device_name`, `last_seen_at` ; `push_subscriptions.retry_payload`, `retry_at`, `retry_until`.
- Le navigateur annonce son nom à chaque ouverture (`PUT /api/session/device`) ; `GET /api/sessions` rend les sessions non expirées avec `current`, `notifications` (`on`, `off`, `none`) ; `PATCH /api/sessions/:id` active ou désactive les notifications de cette session ; `DELETE /api/sessions/:id` la ferme (l'abonnement part en cascade), sauf la session courante (« Se déconnecter » existe déjà). Remplacent `GET/PATCH /api/push/devices`.
- Envoi : tous les abonnements activés d'une session non expirée, en parallèle. L'alerte est close dès qu'un envoi réussit ; chaque appareil en échec garde le message prêt (`retry_payload`) et le tente toutes les heures jusqu'à 24 h (comme le TTL du service de notification).
- La notification de test part même si l'appareil est désactivé (action explicite).
- Fenêtre d'aide : `iOS` non installé → étapes d'installation, sans bouton ; sinon explication + « Activer maintenant » ; ordinateur : le navigateur doit rester lancé ; Android : laisser le navigateur actif en arrière-plan. La plateforme sert à choisir le texte, jamais un comportement. Rouvrable depuis Notifications.

## Approches
1. Liste des sessions (retenue) : montre aussi les appareils sans notifications et permet de les déconnecter.
2. Liste des abonnements seulement : plus simple, mais un appareil connecté sans notifications resterait invisible.
