# Harmonisation de l'interface : conception courte

Date : 2026-12-02. Demandé par Antoine après un tour de l'interface. Maquettes validées : https://claude.ai/artifact/PvnJHPpKpkidYDy6zV5CzZ (boutons A, ambiance option 1, réglages).

## Pourquoi

L'interface 1.0 est correcte mais inégale : des textes qui se contredisent ou emploient un vocabulaire interne, une action de compte (déconnexion) traitée comme un onglet et sans confirmation, une suppression de compte qui peut être confondue avec celle du compte Steam, des boutons peu lisibles (fond transparent, bordure bleue) et un site statique (une seule animation). Antoine veut un site cohérent et d'allure « premium ».

## Objectifs

1. **Réglages réorganisés** en quatre groupes : Compte, Affichage, Notifications, Site.
2. **Déconnexion** sortie de la barre de navigation (qui garde Semaine, Historique, Réglages), placée dans le bloc « Compte Steam », avec confirmation systématique sur place.
3. **Suppression** renommée « Supprimer mes données du site », isolée en bas dans une « zone sensible », avec une phrase visible dès le départ : le compte Steam n'est pas touché. Elle garde sa confirmation.
4. **Textes** : « l'application » devient « le site » (français), « the app » devient « the site » (anglais). Texte de « Préférences » (`settings.preferencesIntro`) réécrit : il ne parle plus que du pays et de la devise, sans « collectes suivantes ». « Installer l'application » devient « Installer sur cet appareil ».
5. **Boutons, option A** : principal plein (accent), secondaire plein discret (surface haute), destructif en fond rouge atténué, coins arrondis à 6 px, retour au survol, au clic et au focus. Remplace les boutons transparents à bordure bleue partout (25 usages).
6. **Pied de page simple** (demande d'Antoine), sans lien : le logo Prisme avec « Steam Promo Tracker » (même composant que la barre du haut), « Site indépendant, non affiliée à Valve. », « Prix, images et noms de jeux : © Valve et leurs éditeurs. » et le numéro de version. Filet fin en haut, texte discret, une colonne sur téléphone. La mention « non affiliée à Valve » reste visible sur toutes les pages (règle du projet).
7. **Ambiance, option 1 « Nuit lumineuse »** : fond en dégradé, cartes de jeu en « verre » (fond translucide, filet clair), barre du haut translucide, pastille de remise en dégradé vert, catégorie active en dégradé bleu. Animations : apparition des listes en cascade (courte), carte qui se soulève avec un halo au survol, transitions de 150 à 250 ms sur boutons, onglets et catégories.

## Non-objectifs

- Le pied de page ne contient aucun lien (ni navigation, ni externe, ni réseaux sociaux).
- Aucun changement de données, d'API ni de base (pas de migration `002_*`).
- Pas de nouveau logo, pas de police nouvelle, rien emprunté à Valve ; la mention « non affiliée à Valve » reste visible.
- Pas de thème clair.
- Pas de réorganisation des écrans Semaine, Historique ni de la fiche d'un jeu au-delà du style.

## Anti-objectifs (échec même si « ça marche »)

- Mouvement envahissant ou qui ralentit les listes de 50 jeux.
- Contrastes qui baissent (le test `test/contrast.test.ts` fait foi et sera étendu aux nouvelles couleurs).
- Animation non coupée quand l'appareil demande de réduire les mouvements.
- Déconnexion hors ligne cassée : elle doit rester possible sans réseau (l'appareil est vidé d'abord).

## Contraintes du projet

- Tout texte visible vient de `web/src/i18n/` (français et anglais, les deux mis à jour).
- Politique de contenu : aucun style ni script en ligne, aucun `data:`, aucune police ni feuille d'un autre site. Dégradés, `backdrop-filter` et animations sont du CSS dans `app.css` : compatibles. L'effet « verre » doit avoir un fond de repli plein quand `backdrop-filter` n'existe pas (détecter la capacité, pas le navigateur).
- Développement piloté par les tests ; tests e2e et unitaires existants à adapter (le test de session touche la déconnexion).

## Approches envisagées

- **Réglages** : (a) garder les blocs à plat et ne corriger que les textes ; (b) regrouper en quatre sections avec déconnexion dans Compte ; (c) sous-pages par thème. **Choix : (b)**, validé sur maquette : (a) ne règle pas l'organisation, (c) alourdit la navigation pour sept blocs.
- **Boutons** : A plein discret, B pilule lumineuse, C accent or. **Choix : A** (Antoine).
- **Ambiance** : option 1 Nuit lumineuse, option 2 Encre et or. **Choix : option 1** (Antoine).

## Décisions de détail (mes choix, à relire)

- Déconnexion : confirmation avec texte « Vous serez déconnecté et les données gardées sur cet appareil seront effacées. Vos listes et vos réglages restent sur votre compte. » ; bouton Annuler a le focus à l'ouverture, comme la suppression de compte.
- Ordre des groupes : Compte (identité, déconnexion, clé d'API), Affichage (langue, pays et devise, jeux masqués), Notifications, Site (installer), puis zone sensible.
- Les groupes sont des titres de section (`h2` de groupe au-dessus des panneaux), pas des panneaux imbriqués.
- Cascade d'apparition : seulement au chargement d'une page de liste, délai de 40 ms par carte pour les 6 premières, pas pour les suivantes.
- Les noms de classes CSS et de clés i18n internes ne sont pas renommés sauf nécessité (`settings.delete` garde sa clé, son texte change).

## À laisser au réalisateur

Valeurs exactes des dégradés et ombres (proches de la maquette), mise à jour des tests de contraste, découpage en tâches (textes, boutons, réglages, ambiance), vérification visuelle avec Chromium.

## Hors périmètre, à vérifier plus tard

Firefox, WebKit et vrais appareils (déjà listés dans `docs/serveur.md`, section 6).
