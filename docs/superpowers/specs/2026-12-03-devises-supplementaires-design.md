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
- Pas de nouvelle langue : l'interface reste en français et en anglais.
- Le pays ne décide plus de la langue : les noms de jeux suivent la langue de l'interface du compte (demande d'Antoine, 2026-12-03). Aujourd'hui un compte US en français voit déjà des noms anglais : ce défaut est corrigé.

## Approches

- **A. Vrais prix Steam par pays, relevés à la demande** — retenue pour les prix. Même mécanisme qu'aujourd'hui ; coût en appels et en base proportionnel aux pays réellement choisis (pire cas : 9 relevés toutes les 5 h).
- Noms : A' un relevé par pays **et** par langue (jusqu'à 2× appels et volume, nouvelle clé des tables) — écarté ; B' table de noms par langue (retenue, moins d'appels).
- Conversion de l'euro au taux du jour — écartée : prix différents de ceux de la boutique, source de taux en plus.

## Conception

- `Country` (`server/src/api.ts`) devient l'union des 9 codes. `COUNTRIES` ne porte plus de langue : le relevé du catalogue d'un pays garde une langue fixe (`english`) et ne sert qu'aux prix et aux remises.
- **Noms par langue (approche B)** : migration `004_game_names.sql`, table `game_names (appid, language, name, search_name)`. Après un relevé, le serveur lit chez Steam (`steam/details.ts`, lots de 100) les noms des jeux qui manquent pour chaque langue d'interface utilisée par un compte actif (`french`, `english`). Les requêtes de `routes/weeks.ts` (affichage, recherche, lettre, tri par nom) joignent `game_names` selon la langue du compte, avec `COALESCE` sur le nom du relevé s'il manque ; les notifications et résumés (`push/digest.ts`, alertes) font de même. Une panne de Steam laisse les noms déjà gardés, comme pour les étiquettes (`catalog/tags.ts`).
- `PUT /api/me` valide déjà `country` avec `Object.keys(COUNTRIES)` : rien à changer.
- Web : `CURRENCIES` par pays ; `Preferences.tsx` génère ses `<option>` depuis la liste ; clés `settings.country.XX` en FR et EN (« Livre sterling (Royaume-Uni) »…).
- Affichage : `Intl.NumberFormat` avec la devise du pays. Steam rend les montants en centièmes de l'unité, y compris pour JPY (à confirmer par l'essai réel) ; si JPY n'était pas en centièmes, une exception par devise est isolée dans `format.ts`.
- Tests (sans appel Steam) : noms servis dans la langue du compte, secours sur le nom du relevé ; recherche et tri par nom dans la bonne langue ; liste serveur et liste web alignées ; `formatPrice` pour chaque pays ; la préférence accepte les nouveaux pays et refuse un code inconnu ; l'e2e change de pays.

## Réglages par défaut à la première connexion (demande d'Antoine)

À la création du compte, la langue et le pays sont choisis d'après le profil Steam au lieu de `fr`/`FR` : `loccountrycode` de `GetPlayerSummaries` (déjà appelé dans `steam/profile.ts`). Langue : `fr` si le code est FR, BE, LU, MC, CH ou CA, sinon `en`. Pays : le code s'il est dans la liste, sinon FR pour la zone euro, sinon US. Sans code (profil qui ne le publie pas), repli sur la langue du navigateur (`fr` → `fr`/FR, sinon `en`/US). Les réglages restent modifiables à tout moment ; un compte existant n'est pas touché. À confirmer par l'essai réel : la présence de `loccountrycode`.

## Essai réel (à lancer par Antoine, avec ses clés)

`docs/essai-steam.md` : `--country` accepte déjà GB, CH, CA ; ajouter BR, JP, PL, AU. À noter : format des prix (JPY, BRL), durée d'un relevé par pays, plafond de promos. Mise à jour de `docs/serveur.md` (section 6).

## Reste au constructeur

Noms exacts des libellés, ordre des options dans les réglages.
