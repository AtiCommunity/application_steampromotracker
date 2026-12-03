# Page de connexion : barre, carte centrée, pied de page

Conception courte (petit changement), validée dans la conversation du 2026-12-03.

## Intention

La page de connexion était une colonne collée en haut, sans barre ni pied de page : elle paraissait à part du reste du site. Elle doit ressembler aux autres pages et montrer l'essentiel d'un coup d'œil.

## Objectifs

- Barre du haut avec le logo et le nom du site (sans navigation : le visiteur n'est pas connecté).
- Carte de connexion centrée à l'horizontale et à la verticale entre la barre et le pied de page.
- Pied de page commun (logo, version, « non affilié à Valve », origine des données), le même que sur les autres pages.
- Contenu de la carte revu : titre « Connexion », une phrase d'accroche, le bouton Steam, deux points rassurants (mot de passe jamais vu, compte créé à la première connexion).

## Hors périmètre

Aucun changement du parcours de connexion, de l'API ni du style général.

## Approches

1. **Réutiliser `Shell` avec un mode visiteur** (retenue) : un seul pied de page et une seule barre à maintenir.
2. Dupliquer barre et pied de page dans `SignedOut` : plus simple à court terme mais deux copies à garder alignées.

## Choix pris sans validation explicite

- La ligne « clé d'API facultative » est retirée de la page de connexion : elle relève des réglages.
- Le titre de la carte devient le `h1` de la page ; la marque de la barre n'est plus un titre.
- L'écran « serveur injoignable » (`App.tsx`) n'est pas touché.
