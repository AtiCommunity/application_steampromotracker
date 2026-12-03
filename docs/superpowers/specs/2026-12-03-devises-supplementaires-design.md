# Devises supplémentaires — conception courte

Date : 2026-12-03. Demandée par Antoine. Complète `2026-12-02-soldes-steam-catalogue-partage-design.md`.

## Intention

Les comptes peuvent choisir d'autres devises que l'euro et le dollar. Les prix restent ceux de la boutique Steam du pays : une devise est un pays Steam, pas une conversion.

## Décisions d'Antoine (2026-12-03)

- Langues de l'interface inchangées : français et anglais, réglage libre du compte.
- Rester basique : les noms de jeux viennent de Steam dans la langue liée au pays (français pour FR, anglais pour les autres), même si l'interface est dans l'autre langue. Pas de table de noms par langue, pas de réglage d'après le profil Steam, pas de migration.

## Buts

- Sept pays ajoutés à FR et US : GB (GBP), CA (CAD), AU (AUD), CH (CHF), PL (PLN), BR (BRL), JP (JPY).
- Le serveur ne relève que les pays qui ont un compte actif (déjà le cas) : un pays inutilisé ne coûte rien.
- Une liste de pays par côté (serveur : `catalog/constants.ts` ; web : `format.ts`), le reste en découle.

## Hors périmètre

Conversion de taux de change ; nouvelles langues ; noms de jeux selon la langue de l'interface ; langue et pays par défaut d'après le profil Steam (idées écartées par Antoine pour rester simple, à reprendre plus tard si besoin).

## Approches

- **Vrais prix Steam par pays, relevés à la demande** — retenue. Même mécanisme qu'aujourd'hui ; coût en appels et en base proportionnel aux pays réellement choisis (pire cas : 9 relevés toutes les 5 h).
- Conversion de l'euro au taux du jour — écartée : prix différents de ceux de la boutique, source de taux en plus.

## Conception

- `Country` (`server/src/api.ts`) devient l'union des 9 codes. `COUNTRIES` donne la langue demandée à Steam : `french` pour FR, `english` pour les autres (modifiable par pays). Le catalogue des étiquettes (`catalog/tags.ts`) prend ses langues de cette liste : inchangé.
- `PUT /api/me` valide déjà `country` avec `Object.keys(COUNTRIES)` : rien à changer. Aucune migration (`country` est du texte libre).
- Web : `CURRENCIES` par pays ; `Preferences.tsx` génère ses `<option>` depuis la liste ; clés `settings.country.XX` en FR et EN.
- Affichage : `Intl.NumberFormat` avec la devise du pays. Steam rend les montants en centièmes de l'unité, y compris pour JPY (à confirmer par l'essai réel) ; sinon une exception par devise est isolée dans `format.ts`.
- Tests (sans appel Steam) : listes serveur et web alignées ; `formatPrice` pour chaque pays ; la préférence accepte les nouveaux pays et refuse un code inconnu.

## Essai réel (à lancer par Antoine, avec ses clés)

`docs/essai-steam.md` : `--country` accepte GB, CH, CA ; ajouter BR, JP, PL, AU. À noter : format des prix (JPY, BRL), durée d'un relevé par pays, plafond de promos. Mise à jour de `docs/serveur.md` (section 6).
