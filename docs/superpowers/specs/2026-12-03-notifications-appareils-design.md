# Notifications par appareil : conception

## Intention
Antoine veut que les notifications soient activées d'office sur chaque appareil, et que les Paramètres listent les appareils avec leur état (activées ou non) et un moyen de les désactiver ou réactiver. (Question « pourquoi » restée sans réponse : on retient la proposition ci-dessous.)

## Contrainte du navigateur
Aucune notification ne peut être activée sans que la personne clique sur « Autoriser » dans la fenêtre du navigateur. « Par défaut » veut donc dire : **le site propose l'activation dès la connexion**, en un geste.

## Objectifs
- À la connexion sur un appareil qui peut recevoir des notifications et n'a pas encore répondu : un bandeau « Activer les notifications ? » (Activer / Plus tard).
- Si l'autorisation est déjà accordée mais que le serveur ne connaît pas l'appareil (base recréée, nouvel abonnement) : réabonnement silencieux, sans question.
- Dans Paramètres : liste des appareils du compte (nom, date d'ajout, dernière activité, activé ou non, « cet appareil »), avec un bouton pour désactiver ou réactiver chacun.

## Hors objectifs
Pas de renommage libre des appareils, pas de suppression définitive d'une ligne, pas de préférences par appareil (les types d'alertes restent au niveau du compte).

## Approches considérées
1. **Colonne `enabled` + nom d'appareil sur `push_subscriptions`** (retenue) : un appareil désactivé à distance reste listé, donc l'état « désactivé » est visible ; l'envoi ignore les lignes désactivées.
2. Supprimer la ligne à la désactivation : plus simple, mais un appareil désactivé disparaît de la liste, et son prochain rafraîchissement le réabonne seul.
3. Garder l'état côté navigateur seulement : impossible de désactiver un autre appareil.

## Conception
- Migration `002_appareils_notifications.sql` : `device_name text`, `last_seen_at timestamptz`, `enabled boolean NOT NULL DEFAULT true` sur `push_subscriptions`.
- `PUT /api/push/subscription` accepte `deviceName` (80 caractères au plus) et `refresh` (booléen). Un appel explicite active la ligne ; un appel `refresh` (synchronisation au démarrage) ne change pas `enabled` et met à jour `last_seen_at`.
- `GET /api/push/devices?endpoint=` : appareils du compte, `current` vrai pour l'abonnement donné. L'adresse d'abonnement n'est jamais renvoyée.
- `PATCH /api/push/devices/:id` `{ enabled }` ; `DELETE` existant inchangé.
- `sendDigests` n'envoie qu'aux lignes `enabled`.
- Web : `device/push.ts` fournit un nom d'appareil (plateforme, navigateur ; affichage seulement) ; `components/NotificationPrompt.tsx` (bandeau) ; liste dans `views/settings/Devices.tsx`.
- Le « Plus tard » est mémorisé sur l'appareil (clé de stockage) ; l'état refusé n'est plus proposé, la liste dit comment le rouvrir.

## À la charge du constructeur
Libellés fr/en, style du bandeau et de la liste.
