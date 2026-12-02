# Images des jeux sur téléphone — conception courte

**But** : sur téléphone, la miniature d'un jeu (4,5 rem, environ 72 px sur 360 px d'écran, soit 20 % de la ligne) est trop petite. Demandé par l'utilisateur, dans la 1.0 ; il a choisi A, puis A2 (prix sous l'image, image et prix centrés verticalement) le 2026-12-02 après sa capture : le vide sous la miniature gâchait la place.

**Approches** : (A) miniature plus large, prix sous le nom — remplacée par A2 (laissait un vide sous l'image) ; (A3) image pleine hauteur recadrée — rejetée ; (B) image pleine largeur au-dessus du texte — rejetée (2 à 3 jeux par écran) ; (C) image pleine largeur avec la remise en surimpression — rejetée (change le parcours de la liste).

**Conception**
- Sous 700 px, `.tile-row` devient une grille : colonne gauche de 8 rem (128 px) avec la miniature puis le prix (remise et montant) dessous, centrée en hauteur dans la ligne ; nom, avis et étiquettes à droite, sur toute la hauteur.
- Le numéro de classement (variante « avis ») garde sa colonne (classe `tile-row-numbered`).
- Dès 700 px, rien ne change. Tuiles (`GameTile`) et fiche inchangées. Aucun texte, aucune image, aucune règle de contenu ne change ; CSS seulement, plus une classe.

**Non vérifié ici** : rendu sur de vrais téléphones ; l'utilisateur confirmera sur sa version déployée.
