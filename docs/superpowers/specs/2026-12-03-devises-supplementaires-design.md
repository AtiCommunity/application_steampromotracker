# Devises supplémentaires — conception courte

Date : 2026-12-03. Demandée par Antoine. Complète `2026-12-02-soldes-steam-catalogue-partage-design.md`.

## Intention

Les comptes peuvent choisir d'autres devises que l'euro et le dollar. Les prix restent ceux de la boutique Steam du pays : une devise est un pays Steam, pas une conversion. Les langues du site restent le français et l'anglais (décision d'Antoine).

## Buts

- Sept pays ajoutés à FR et US : GB (GBP), CA (CAD), AU (AUD), CH (CHF), PL (PLN), BR (BRL), JP (JPY).
- Le serveur ne relève que les pays qui ont un compte actif (déjà le cas) : un pays inutilisé ne coûte rien.
- Une seule liste de pays par côté (serveur : `catalog/constants.ts` ; web : `format.ts`), le reste en découle.

## Hors périmètre

- Pas de conversion de taux de change ni de source de taux.
- Pas de nouvelle langue : les noms et étiquettes viennent de Steam en `french` ou `english` selon la langue du compte.
- Pas de migration : `accounts.country` et `catalog_*.country` sont du texte libre (`001_init.sql`).

## Approches

- **A. Vrais prix Steam par pays, relevés à la demande** — retenue. Même mécanisme qu'aujourd'hui ; coût en appels et en base proportionnel aux pays réellement choisis (pire cas : 9 relevés toutes les 5 h).
- B. Conversion de l'euro au taux du jour — écartée : prix différents de ceux de la boutique, source de taux en plus.

## Conception

- `Country` (`server/src/api.ts`) devient l'union des 9 codes. `COUNTRIES` donne, par pays, la langue demandée à Steam : `french` pour FR, `english` pour les autres (choix de l'implémenteur, modifiable par pays).
- `PUT /api/me` valide déjà `country` avec `Object.keys(COUNTRIES)` : rien à changer.
- Web : `CURRENCIES` par pays ; `Preferences.tsx` génère ses `<option>` depuis la liste ; clés `settings.country.XX` en FR et EN (« Livre sterling (Royaume-Uni) »…).
- Affichage : `Intl.NumberFormat` avec la devise du pays. Steam rend les montants en centièmes de l'unité, y compris pour JPY (à confirmer par l'essai réel) ; si JPY n'était pas en centièmes, une exception par devise est isolée dans `format.ts`.
- Tests (sans appel Steam) : liste serveur et liste web alignées ; `formatPrice` pour chaque pays ; la préférence accepte les nouveaux pays et refuse un code inconnu ; l'e2e change de pays.

## Essai réel (à lancer par Antoine, avec ses clés)

`docs/essai-steam.md` : `--country` accepte déjà GB, CH, CA ; ajouter BR, JP, PL, AU. À noter : format des prix (JPY, BRL), durée d'un relevé par pays, plafond de promos. Mise à jour de `docs/serveur.md` (section 6).

## Reste au constructeur

Noms exacts des libellés, ordre des options dans les réglages.
