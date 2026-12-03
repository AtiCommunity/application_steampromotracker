# Accueil par rubriques — plan

Conception : `docs/superpowers/specs/2026-12-03-accueil-par-rubriques-design.md`. Branche `feat/accueil-par-rubriques`.

1. **Numérotation** (test d'abord, `web/test/week.test.tsx`) : `ListView` passe `(page - 1) * 50 + index + 1` ; même règle que la taille de page du serveur.
2. **Serveur** (`server/src/api.ts`, `routes/weeks.ts`, tests `weeks`/`contract`) : `leads` ajoute `gifts`, `wishlist`, `followed` à 5 jeux.
3. **Web, accueil** (`views/week/Home.tsx`, `web/test/home.test.tsx`, `device/store.ts` si la copie gardée change) : sections À offrir, Mes envies, Suivis ; section vide repliée sur son message ; « Tout voir » pointe sur la rubrique.
4. **Web, navigation** (`components/CategoryTabs.tsx`, `views/Week.tsx`, `web/test/week.test.tsx`) : onglets Accueil et Tout ; « ← Accueil » dans l'en-tête d'une rubrique.
5. **i18n FR/EN** pour les nouveaux textes, fausse API des e2e (`web/e2e/fake-server.ts`), `docs/` à jour.
6. Vérifications : `npm test`, `npm run typecheck`, `npm run build -w @soldes/web`, e2e Chromium ; tests avec base laissés à la CI.
