# Accueil en un seul appel

Validé par Antoine (2026-12-09). Complète `2026-12-02-soldes-steam-catalogue-partage-design.md` et s'appuie sur la mémoire du site de la PR #85 (`web/src/data/memory.ts`).

## Problème

À l'arrivée d'un compte connecté, le site enchaîne trois appels l'un après l'autre : `GET /api/me`, `GET /api/weeks`, puis `GET /api/weeks/:semaine`. Chacun attend le précédent (le profil donne le compte, la liste donne la dernière semaine). Un visiteur enchaîne `GET /api/me` (401) puis `GET /api/public/home`.

## Décisions

1. **Un point d'accès `GET /api/home`** (compte connecté, 401 sinon comme `/api/me`) rend `{ profile, weeks, week }` :
   - `profile` : exactement la réponse de `/api/me` ;
   - `weeks` : exactement la réponse de `/api/weeks` (liste des semaines, état de la collecte) ;
   - `week` : exactement la réponse de `/api/weeks/:semaine` pour la **semaine la plus récente** seulement, ou `null` si le compte n'a encore aucune liste.
   Les trois routes existantes ne changent pas : l'historique, les réglages et le rechargement les utilisent encore. Le serveur en partage le code (aucune règle dupliquée).
2. **Côté site**, `startSession` appelle `/api/home` à la place de `/api/me`. Il enregistre le profil sur l'appareil (comme avant), garde `weeks` et `week` dans la mémoire du site (`rememberWeeks`, `rememberWeek`, clé `ownerOf(profile)`) et sur l'appareil (copie hors connexion, comme `loadWeeks`/`loadWeek`). `useWeek` trouve alors une mémoire fraîche et ne demande plus rien.
3. **Hors connexion ou serveur injoignable** : inchangé (profil gardé sur l'appareil, semaines gardées sur l'appareil).
4. **Visiteur** : si l'appareil ne garde aucun profil (jamais connecté ici), `startSession` lance `GET /api/public/home` (pays et langue de ses réglages de visiteur) **en même temps** que `/api/home`. Si la session est absente, la réponse est déjà là et `usePublicHome` la reprend (une seule fois) au lieu de la redemander. Un appareil qui garde un profil ne lance pas cette lecture : ce serait un appel de trop pour la plupart des comptes.

## Hors sujet

Aucune semaine passée n'est incluse. Aucun changement de la forme des réponses existantes.

## Essais

- Serveur : `/api/home` égale `/api/me` + `/api/weeks` + `/api/weeks/:semaine` ; sans liste, `week` vaut `null` ; 401 sans session ; la remise minimale du compte s'applique.
- Site : un compte connecté fait un seul appel (`/api/home`) avant l'accueil ; un visiteur sans profil sur l'appareil lance en parallèle l'accueil public et ne le relit pas ; hors connexion, le profil et les semaines gardés servent.
