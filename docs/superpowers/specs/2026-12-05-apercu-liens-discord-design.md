# Aperçu des liens partagés (Discord et autres)

## Intention
Un lien vers un jeu du site (`?jeu=<appid>`) collé dans Discord, Slack, Messenger… doit afficher une carte : image du jeu, nom, remise, prix, fin de promotion.

## Cause
Les robots de ces services ne lisent que le HTML brut (balises Open Graph / Twitter) et n'exécutent pas le JavaScript. Le serveur renvoyait toujours la même coquille `index.html`, sans ces balises ; la fiche ne se construit que dans le navigateur, après connexion.

## Conception (validée par Antoine, 2026-12-05)
- Le serveur ajoute au HTML des pages (`/`, `/semaines/:semaine`) les balises `og:*`, `twitter:card`, `theme-color` quand l'adresse porte `?jeu=`. Les données viennent du catalogue partagé (aucun compte lu, aucun appel à Steam) ; l'image est celle de Steam déjà en base (adresse seule, rien n'est hébergé).
- Les liens portent les réglages de celui qui partage : `pays` (devise, catalogue) et `langue` (`fr` ou `en`). L'application les ajoute à l'adresse d'une fiche ouverte par un utilisateur connecté. Sans paramètre (ou valeur inconnue) : français, France, euro.
- Jeu inconnu, semaine inconnue, base en panne : la page est servie telle quelle (aperçu générique du site).
- Non-objectifs : aucune donnée personnelle dans l'aperçu ; pas d'image générée ; la politique de contenu ne change pas.

## Approches écartées
- Pré-rendu complet côté serveur : trop lourd, l'application reste une SPA.
- Un service d'aperçu séparé : une pièce de plus à héberger pour rien.
