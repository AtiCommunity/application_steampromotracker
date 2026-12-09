# Site vivant : étiquettes à la seconde et signal du serveur

Date : 2026-12-09. Branche `feat/site-temps-reel`. Demandé par Antoine.

## Pourquoi

Une fois la page chargée, rien ne bouge : un jeu au « Dernier jour » ne devient jamais « Terminée » sous les yeux de l'utilisateur, et une collecte de 5 h qui apporte de nouvelles promos reste invisible jusqu'au rechargement. Antoine veut que le site, une fois ouvert, reste juste, **sans** que la liste bouge pendant qu'on la lit. La collecte reste toutes les 5 h (ne pas la changer).

## Décisions d'Antoine

- « Terminée » s'affiche côté site dès que la date de fin est passée (règle précédente « seule la collecte décide » abandonnée). Si la collecte suivante revoit une promo (nouvelle période, remise éventuellement différente), le jeu revient comme un jeu normal.
- Le jeu terminé reste à sa place, grisé, avec le badge ; il sort des rubriques au prochain rafraîchissement.
- Pas de réaffichage automatique des rubriques sous les yeux : après une collecte, un bandeau discret « Nouvelles promos · Actualiser ». Rafraîchissement **automatique** seulement au retour sur l'onglet (ou à la reconnexion), jamais pendant qu'on regarde.

## Objectifs

1. Badges à l'heure, sans serveur : Terminée, Dernier jour (< 24 h), Se termine bientôt (< 3 j), compte à rebours dans la dernière heure (ex. « 42 min »).
2. Signal serveur → site à la fin d'une collecte (et du catalogue), qui fait apparaître le bandeau.
3. Remise à jour automatique au retour au premier plan et à la reconnexion réseau.

## Hors périmètre (idées gardées pour plus tard)

Synchronisation ♥ / masqués / réglages entre appareils ; bandeau dans la fiche ouverte quand le prix change ; modification du rythme de collecte.

## Anti-objectifs

Aucune liste qui saute, aucun rechargement de la page, aucune perte de défilement ni de filtre. Aucune charge sur Steam. Aucun script ou style en ligne (politique de contenu).

## Approches

- **A. SSE + horloge dans le site (retenue).** `GET /api/events` (flux d'événements, une connexion légère par page ouverte, battement toutes les 25 s, `X-Accel`/`flush` géré par Caddy). Le serveur y envoie `{type:"collected", at}`. L'horloge du site recalcule les badges.
- B. Interrogation toutes les 30 s : plus simple mais moins vivant et du trafic inutile.
- C. WebSocket : inutile, le flux est à sens unique.

## Conception

### Horloge du site (`web/src/data/useNow.ts`)
Un seul contexte `NowProvider` donne `now` à toute l'application. Il ne se réveille **que** à la prochaine échéance utile : la plus proche des dates de fin des jeux affichés qui franchissent un seuil (24 h, 3 j, fin) ou, dans la dernière heure, chaque minute. Pas de tick chaque seconde sur toute la page. `stateOf(game, now)` (`StateBadge.tsx`) change : fin passée → `ended` même sans `endedAt` ; la carte prend la classe grisée existante des jeux terminés. Les `Date.now()` par défaut sont remplacés par le contexte. Prise en compte du décalage d'horloge de l'appareil : le serveur renvoie son heure (`serverTime` dans `/api/me` et `/api/public/home`), le site garde l'écart.

### Signal serveur (`server/src/events/`)
Un `EventHub` en mémoire (un seul serveur, un seul processus) : `subscribe(res)` / `publish(event)`. `Scheduler` appelle `publish({type:"collected"})` après une collecte de compte réussie et après le catalogue ; seul le compte concerné reçoit son signal (le catalogue touche tout le monde). Route `GET /api/events` : session facultative (visiteur : signaux de catalogue seulement), limitée par connexion et par IP, même garde d'origine que le reste ; `Content-Type: text/event-stream`, battement, fermeture propre à l'arrêt. `sw.js` n'intercepte pas `/api/`.

### Côté site (`web/src/data/useLive.ts`)
`EventSource` ouvert tant que la page est visible. Réception de `collected` → état `fresh=true` → bandeau « Nouvelles promos · Actualiser » (haut de page, fixe, discret, `role="status"`, fermable, pas de focus volé). Clic → `reload` de la semaine et des listes ouvertes (`useWeek.reload`, `useList`) en conservant défilement, filtres et page. Retour au premier plan, ou événement `online` : relecture silencieuse si un signal a été manqué (comparaison de `collectedAt`) ; sans changement, rien n'est modifié. Si `EventSource` est absent ou échoue : repli sur la relecture au retour sur l'onglet existante (détecter la capacité, pas le navigateur).

### Textes (FR/EN, `web/src/i18n/`)
`live.newDeals` « Nouvelles promos » / « New deals », `live.refresh` « Actualiser » / « Refresh », `live.dismiss`, `game.endsIn` (compte à rebours).

## Contraintes

Politique de contenu : `connect-src 'self'` couvre `/api/events`. Caddy : `reverse_proxy` laisse passer le flux ; ajouter `flush_interval -1` pour cette route. Le flux ne porte aucune donnée personnelle, seulement un signal.

## À la charge du constructeur

Nom exact des classes CSS grisées ; format du compte à rebours ; limites de connexions SSE ; tests (horloge avec faux temps, `EventHub`, route avec `app.inject`, e2e : bandeau après un `publish`, pas de saut de défilement) ; `docs/serveur.md` (Caddy, essai sur le serveur de test).

## Vérifications restantes (hors atelier)

Flux SSE derrière Caddy et Tailscale, Firefox/WebKit, vrais appareils.
