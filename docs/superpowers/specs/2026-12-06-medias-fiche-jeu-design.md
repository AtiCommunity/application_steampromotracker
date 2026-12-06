# Médias de la fiche d'un jeu : conception

Validée par Antoine le 2026-12-06 (maquette : `captures/medias-fiche/` du dossier du projet).

## Pourquoi
Antoine veut, dans la fiche de n'importe quelle carte, voir les captures d'écran et les trailers fournis par Steam, et les lire sans quitter le site : décider d'acheter et découvrir le jeu.

## Décisions
- **Lecture à la demande**, par le serveur, avec la clé serveur : `IStoreBrowseService/GetItems` avec `include_screenshots` et `include_trailers`. Le résultat est gardé en base (table `game_media`, 7 jours, résultat vide gardé aussi). Rien n'est ajouté à la collecte.
- Routes : `GET /api/games/:appid/media` (compte) et `GET /api/public/games/:appid/media` (visiteur). Seuls les jeux connus du catalogue (`game_infos`) sont servis ; 60 lectures par minute.
- **Contenu adulte** : un jeu à étiquette adulte masqué pour le lecteur répond 404 ; les captures « mature_content » de Steam ne sont jamais gardées.
- **Interface** : la galerie remplace l'image d'en-tête dans la fiche. Premier média = l'image d'en-tête (avec ▶ s'il y a un trailer, lu au clic seulement), puis trailers, puis captures ; flèches, compteur, rangée de miniatures. Sans média, la fiche reste comme avant.
- **Politique de contenu** : `media-src` (le site, `blob:` pour le flux HLS lu par hls.js, et `video.akamai.steamstatic.com`) et `connect-src` (le site et `video.akamai.steamstatic.com`), sans joker. Les vidéos sont sous `store_trailers/` de l'hôte vidéo ; les captures et affiches sous `store_item_assets/` de l'hôte d'images. Les adresses reçues de Steam sont rejetées si leur hôte n'est pas dans cette liste.
- Seul `server/src/steam/` parle à Steam (`steam/media.ts`).

## Non-objectifs
Pas de DASH (HLS seulement) ; pas de plein écran personnalisé (celui du navigateur) ; pas de médias dans les cartes ni hors connexion.

## À vérifier par Antoine (le serveur d'ici ne peut pas appeler Steam)
La forme exacte de la réponse de `GetItems` (clés `screenshots`, `trailers`, base des adresses) et la présence de fichiers MP4 directs : commande dans `docs/essai-steam.md`. Le lecteur est écrit pour une forme supposée et tolérante ; il rend « aucun média » plutôt que de planter.
