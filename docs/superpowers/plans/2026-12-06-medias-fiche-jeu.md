# Plan 9 : médias de la fiche d'un jeu

Conception : `docs/superpowers/specs/2026-12-06-medias-fiche-jeu-design.md`. Branche `feat/medias-fiche-jeu`.

1. `steam/media.ts` : paramètres et lecture tolérante de la réponse (test sur une fixture inventée).
2. Migration `005_medias_jeux.sql` + type `GameMedia` dans `api.ts`.
3. `routes/media.ts` : lecture en base, sinon Steam, cache 7 jours ; routes compte et visiteur ; filtre adulte ; test avec faux Steam.
4. `content-policy.ts` : `media-src` et hôte d'images.
5. Web : `data/useMedia.ts`, `components/Gallery.tsx` (clavier, lecture au clic), textes FR/EN, styles, branchement dans `GameDetails`.
6. Faux serveur et essai e2e ; docs (`docs/essai-steam.md`, `CLAUDE.md`) ; captures réelles.
