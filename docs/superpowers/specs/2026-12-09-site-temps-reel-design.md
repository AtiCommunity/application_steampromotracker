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
4. Synchronisation entre appareils : ♥ et jeux masqués, réglages du compte et envies du moment faits sur un appareil apparaissent sur les autres ouverts.
5. Fiche ouverte : si le prix, la remise ou la fin de la promo change (collecte) ou si la promo n'est plus listée, une bande dans la fiche le dit, sans rien changer d'office.

## Hors périmètre

Modification du rythme de collecte (reste 5 h). Antoine a demandé (2026-12-09) d'inclure la synchronisation entre appareils et la bande de la fiche dans cette version : ils ne sont plus « pour plus tard ».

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

### Synchronisation entre appareils (mes choix)
Chaque page ouvre le flux avec un identifiant aléatoire (`/api/events?id=<aléatoire>`, jamais lié au compte ni gardé). Toute route d'écriture du compte (`PATCH /api/me`, `PUT`/`DELETE /api/games/:appid/mark`, envies du moment) publie `{type:"account", scope:"marks"|"profile"|"interests"}` aux autres flux **du même compte**, en excluant le flux d'origine (qui connaît déjà le changement : pas d'écho). L'appareil qui reçoit : ♥ et masqués se mettent à jour sur place (petit changement attendu), le profil (pays, langue, remise) est relu et appliqué ; les rubriques ne bougent pas, le bandeau dit alors « Modifié sur un autre appareil · Actualiser ». Un changement de pays ou de remise relit les listes **seulement** au clic.

### Fiche ouverte : prix qui change (mes choix)
Nouvelle route `GET /api/weeks/:semaine/game/:appid` (connecté) et `GET /api/public/game/:appid` (visiteur) : un seul `Game` avec les règles de lecture existantes, 404 si le jeu n'est plus listé. À un signal `collected`, si une fiche est ouverte, le site lit ce jeu (une requête) et le compare à celui affiché (prix, remise, `endsAt`, `endedAt`). Si ça diffère : bande dans la fiche « Le prix a changé : 9,99 € (−50 %) · Mettre à jour » ; si 404 : « Cette promo n'est plus listée ». Rien n'est remplacé sans clic.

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
