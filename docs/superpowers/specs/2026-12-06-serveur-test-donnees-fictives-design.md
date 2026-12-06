# Serveur de test : données fictives légères (conception)

Statut : **proposée**, à valider par Antoine (« go »). Complète `docs/serveur.md`, « Instance de test privée ».

## Pourquoi

Le serveur de test collecte aujourd'hui le vrai catalogue Steam (des milliers de jeux, par pays, chaque jour, conservé sans limite) : le disque du VPS se remplit. Le test n'a besoin que de **peu de jeux** mais de **beaucoup de cas** : plusieurs pays et devises, plusieurs semaines d'historique, promos de toutes sortes. Il ne doit plus appeler Steam du tout.

## Objectifs

- Un « mode démo » réservé au test : `DEMO_DATA=1`, posé seulement dans `compose.test.yaml`.
- Environ 120 jeux fictifs, 9 pays, la semaine en cours + 52 semaines d'historique (une année) : quelques milliers de lignes (moins de 10 Mo), contre des centaines de Mo.
- Toujours à jour sans intervention : la semaine en cours est régénérée chaque jour à 5 h (Paris), avec des dates relatives à « maintenant » (« Dernier jour », « Se termine bientôt » restent visibles).
- Aucun appel à Steam, aucune clé Steam nécessaire pour le test (la connexion Steam OpenID, elle, reste réelle).

## Non-objectifs

- Aucun changement du comportement de la production : sans `DEMO_DATA`, le code est inchangé.
- Pas de médias de fiche, pas de vrais noms ni de vraies images de jeux.
- Pas de remplacement de la connexion Steam.

## Approches étudiées

1. **Mode démo dans le serveur (retenue).** Un générateur déterministe remplace le collecteur Steam et la lecture de la bibliothèque / liste de souhaits ; tout le reste (classement, listes, alertes, routes) est le vrai code. Toujours frais, très peu de code touché.
2. Jeu de données SQL fixe, chargé une fois. Se périme (dates de fin, semaine courante) et le serveur appellerait Steam dès le prochain 5 h : il faudrait de toute façon un mode sans collecte.
3. Faux serveur Steam (JSON au format de l'API). Exerce les analyseurs réels, mais bien plus de code, couplé aux formats de Steam, pour peu de gain : les analyseurs ont déjà leurs tests sur de vraies captures.

## Conception (approche 1)

- **Config.** `DEMO_DATA=1` → `config.demo`. `STEAM_SERVER_KEY` devient facultative en mode démo (`compose.test.yaml` pose une valeur factice).
- **Aucun appel à Steam.** En mode démo, `http` est un `JsonGetter` qui lève `SteamUnavailable` aussitôt (le nom du compte reste vide, c'est facultatif). `server/src/demo/` ne contient aucun appel à Steam.
- **`demo/catalog.ts`.** `DemoCatalog.ensure(country)`, même contrat que `CatalogCollector.ensure` : si le dernier relevé date d'après le dernier 5 h, il est rendu ; sinon la semaine en cours du pays est régénérée (deux relevés, pour que « Nouveau » et « terminée » existent), les semaines passées manquantes sont créées, `game_infos` et `tags` (français et anglais) sont remplis. Au démarrage, tous les pays sont préparés (les visiteurs sans compte voient une liste) ; le planificateur appelle `ensure` pour tous les pays.
- **`demo/data.ts`** (pur, testé sans base). PRNG à graine fixe par jeu. Cas couverts : remises de 1 % à 100 % (gratuit), prix de 0,49 à plus de 100 (1 à 4 chiffres), `ends_at` dans 3 h / 2 jours / 6 jours / absent / passé (promo expirée, `ended_at`), jeux nouveaux au dernier relevé, jeux déjà terminés, jeux sans avis / avis faibles / « Très positives », sans étiquette, étiquettes de contenu adulte (12095, 6650, 24904, 9130), noms français pour FR et anglais ailleurs, prix formatés par devise (EUR, USD, GBP, CAD, AUD, CHF, PLN, BRL, JPY), jeux sans image.
- **Historique.** 52 semaines passées, chaque jeu y figure selon une règle : jamais soldé avant, soldé souvent, remise croissante, prix au plus bas cette semaine.
- **Compte de démo.** `DemoAccountSource` remplace, dans `classify.ts`, la lecture de la bibliothèque et de la liste de souhaits : une bibliothèque de ~25 jeux (temps de jeu variés, goûts dépendant du compte), une liste de souhaits de ~8 jeux dont des jeux en promo. « Pour vous », « À offrir », « Liste de souhaits », alertes fonctionnent comme en vrai.
- **Images.** Image de couverture SVG générée (`/demo/cover/<appid>.svg`, servie seulement en mode démo, couvert par `img-src 'self'`), absente pour certains jeux.
- **Garde-fous.** Un marqueur `demo_data` dans `settings`. Mode démo sur une base contenant déjà des relevés réels → refus de démarrer, avec le message « recréez le volume de test ». Marqueur présent sans `DEMO_DATA` → refus aussi : des données fictives ne peuvent jamais servir la production.
- **Tests (sans Steam).** Générateur (couverture des cas, déterminisme), base (idempotence de `ensure`, volume, classement d'un compte de démo, refus des garde-fous), configuration, et un test de déploiement : `DEMO_DATA` présent dans `compose.test.yaml`, absent de `compose.yaml`.
- **Documentation.** `docs/serveur.md` : section « Données fictives du test » avec les étapes de bascule et le retour au vrai catalogue.

## Choix laissés au constructeur

Taille exacte du jeu (120 jeux visé), listes de mots pour les noms fictifs, formes des couvertures SVG, règles précises de l'historique.
