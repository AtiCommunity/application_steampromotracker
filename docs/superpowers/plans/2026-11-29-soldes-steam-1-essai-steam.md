# Soldes Steam, plan 1 : essai Steam — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prouver avec de vraies réponses que Steam fournit les données nécessaires, et livrer le module Python qui les lit.

**Architecture:** Un paquet `soldes.steam`, sans base ni API web, isole tous les appels à Steam derrière des fonctions typées. Un script de capture enregistre de vraies réponses ; elles servent ensuite de tests de contrat. Le serveur du plan 2 réutilisera ce paquet.

**Tech Stack:** Python 3.12 ou plus, httpx, pytest.

**Spec:** `docs/superpowers/specs/2026-11-29-soldes-steam-design.md`, validée le 2026-11-29.

## Suite des plans

| Plan | Contenu | Condition de départ |
|---|---|---|
| **1 (ce plan)** | Essai Steam | Spec validée |
| 2 | Serveur : connexion Steam, invitations, comptes, clés, collecte, historique | Plan 1 concluant |
| 3 | Applications Flutter | API du plan 2 |
| 4 | Notifications | Plans 2 et 3 |
| 5 | Finition, paquets, sauvegarde, déploiement VPS | Plan 4 |

La génération par IA est retirée de la spec : aucun plan ne la contient.

## Global Constraints

- SteamDB n'est jamais utilisé.
- La lecture de Steam est isolée dans le paquet `soldes.steam` ; rien d'autre n'appelle Steam.
- Remise égale ou supérieure au seuil choisi ; 50 % par défaut et au minimum (le minimum est une proposition de la spec).
- Jeux seuls, sans extensions ni logiciels.
- La collecte des promos utilise uniquement la clé du serveur.
- Bibliothèque : la clé personnelle sert si elle est présente ; si elle est invalide, le signaler puis essayer la clé du serveur.
- Une bibliothèque inaccessible n'est jamais traitée comme une bibliothèque vide.
- Prix régionaux de Steam, sans conversion ; euro (`FR`) par défaut.
- Aucune clé dans le code, les fichiers versionnés, les fixtures, les messages d'erreur ou les journaux.

## Ce qui n'est pas vérifié

`IStoreQueryService/Query` n'est pas officiellement documentée. La [documentation communautaire](https://github.com/benhurk/IStoreQueryService-Query-v1-Documentation/blob/main/README.md) nomme le filtre `filter` et ne décrit ni la réponse ni le filtre de remise. Les [protobufs suivis](https://raw.githubusercontent.com/SteamDatabase/Protobufs/master/webui/service_storequery.proto) indiquent un filtre de remise minimale. **Les noms de champs des tâches 3 à 5 sont donc des hypothèses.** La tâche 2 les confronte à de vraies réponses. En cas d'écart, corriger les interfaces, les tests et ce plan avant de continuer.

## Review Focus

1. Steam ignore le filtre de remise : aucun jeu sous le seuil ne doit sortir du module (tâche 3).
2. Article sans prix, sans remise ou mal formé au milieu d'une page : il est écarté sans perdre les autres ; une réponse au format inconnu lève une erreur au lieu de rendre une liste vide (tâche 3).
3. Bibliothèque privée, comparée à une bibliothèque publique vide : `None` pour la première, liste vide pour la seconde (tâche 4).
4. Panne, délai dépassé ou limite de débit : nouveaux essais bornés, puis erreur sans clé dans le texte (tâche 1).
5. Pages qui se chevauchent pendant que les soldes changent : aucun doublon et aucune boucle sans fin (tâche 3).

## Fichiers

```
.gitignore
server/pyproject.toml
server/src/soldes/__init__.py
server/src/soldes/steam/__init__.py
server/src/soldes/steam/errors.py     erreurs du module
server/src/soldes/steam/http.py       requêtes, essais, masquage des clés
server/src/soldes/steam/models.py     types de données
server/src/soldes/steam/deals.py      promos
server/src/soldes/steam/library.py    bibliothèque et choix de la clé
server/src/soldes/steam/details.py    étiquettes, avis, images
server/scripts/capture_steam.py       capture de vraies réponses
server/scripts/check_steam.py         rapport de l'essai
server/tests/                         un fichier de test par module
server/tests/fixtures/real/           captures nettoyées
docs/essai-steam.md                   résultat et décision
```

Toutes les commandes `pytest` et `python` se lancent depuis `server/`.

---

### Task 1: Socle et client HTTP sûr

**Files:**
- Create: `.gitignore`, `server/pyproject.toml`, les deux `__init__.py`, `errors.py`, `http.py`
- Test: `server/tests/test_http.py`

**Interfaces:**
- Produces: `SteamError(Exception)` et ses sous-classes `SteamUnavailable`, `SteamKeyRejected`, `SteamFormatError`
- Produces: `SteamHttp(transport: httpx.BaseTransport | None = None, attempts: int = 3, timeout: float = 20.0, sleep: Callable[[float], None] = time.sleep)` avec `get_json(url: str, params: dict[str, str]) -> dict`

- [ ] **Step 1: Préparer le projet**

`git init` si nécessaire. `pyproject.toml` : paquet `soldes` en disposition `src`, `requires-python = ">=3.12"`, dépendance `httpx`, extra `dev` avec `pytest`. `.gitignore` : `.env`, `.venv/`, `__pycache__/`, `server/captures/`.

Run: `python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"` (sous Windows : `.venv\Scripts\activate`)
Expected: installation sans erreur

- [ ] **Step 2: Écrire les tests**

```python
import httpx, pytest
from soldes.steam.errors import SteamFormatError, SteamKeyRejected, SteamUnavailable
from soldes.steam.http import SteamHttp

URL, KEY = "https://api.steampowered.com/x", "SECRET123"

def client(handler):
    return SteamHttp(transport=httpx.MockTransport(handler), sleep=lambda s: None)

@pytest.mark.parametrize("status", [429, 500, 503])
def test_retries_then_raises_without_key(status):
    calls = []
    def handler(req):
        calls.append(1)
        return httpx.Response(status)
    with pytest.raises(SteamUnavailable) as e:
        client(handler).get_json(URL, {"key": KEY})
    assert len(calls) == 3
    assert KEY not in str(e.value)
    assert e.value.__cause__ is None and e.value.__suppress_context__

def test_timeout_then_success():
    calls = []
    def handler(req):
        calls.append(1)
        if len(calls) == 1:
            raise httpx.ReadTimeout("boom", request=req)
        return httpx.Response(200, json={"ok": 1})
    assert client(handler).get_json(URL, {"key": KEY}) == {"ok": 1}

@pytest.mark.parametrize("status", [401, 403])
def test_rejected_key_is_not_retried(status):
    calls = []
    def handler(req):
        calls.append(1)
        return httpx.Response(status)
    with pytest.raises(SteamKeyRejected):
        client(handler).get_json(URL, {"key": KEY})
    assert len(calls) == 1

@pytest.mark.parametrize("body", [b"<html>", b"[1]"])
def test_unexpected_body(body):
    with pytest.raises(SteamFormatError):
        client(lambda r: httpx.Response(200, content=body)).get_json(URL, {})

def test_key_never_logged(caplog):
    caplog.set_level("DEBUG")
    client(lambda r: httpx.Response(200, json={})).get_json(URL, {"key": KEY})
    assert KEY not in caplog.text
```

- [ ] **Step 3: Vérifier l'échec**

Run: `pytest tests/test_http.py -v`
Expected: FAIL (`ModuleNotFoundError`)

- [ ] **Step 4: Implémenter `errors.py` et `http.py`**

Attentes de 1 puis 2 secondes entre les essais. Les autres statuts 4xx lèvent `SteamError` sans nouvel essai. Lever avec `from None`, sans URL. httpx journalise les URL complètes : régler les journaux `httpx` et `httpcore` sur `WARNING`.

- [ ] **Step 5: Vérifier la réussite**

Run: `pytest tests/test_http.py -v`
Expected: tous les tests PASS

- [ ] **Step 6: Commit**

```bash
git add .gitignore server docs
git commit -m "feat: client HTTP Steam avec essais et masquage des cles"
```

---

### Task 2: Capture de vraies réponses (point d'arrêt)

**Files:**
- Create: `server/scripts/capture_steam.py`, `server/tests/fixtures/real/*.json`
- Test: `server/tests/test_capture.py`

**Interfaces:**
- Consumes: `SteamHttp.get_json`
- Produces: `anonymize(data: dict) -> dict` et les fichiers `deals_FR.json`, `deals_US.json`, `deals_FR_70.json`, `library_public.json`, `library_private_server_key.json`, `library_private_own_key.json`, `items_FR.json`

**Prérequis, à fournir par la personne** (jamais dans la conversation) :
- Une **nouvelle** clé du serveur. L'ancienne, écrite en clair dans la tâche planifiée, est à remplacer.
- Un second compte Steam, avec son accord : d'abord public, puis privé, et sa propre clé pour le cas privé.
- Variables d'environnement : `STEAM_SERVER_KEY`, `STEAM_TEST_ID`, `STEAM_TEST_KEY`.

Cette tâche exige un accès à `api.steampowered.com`.

- [ ] **Step 1: Écrire le test d'anonymisation**

```python
from capture_steam import anonymize

def test_library_is_anonymized():
    raw = {"response": {"game_count": 9, "games": [
        {"appid": 620, "name": "Portal 2", "playtime_forever": 5, "rtime_last_played": 1700000000}] * 9}}
    out = anonymize(raw)["response"]
    assert len(out["games"]) == 5 and out["game_count"] == 5
    assert set(out["games"][0]) == {"appid", "name", "playtime_forever"}
```

Ajouter `pythonpath = ["scripts"]` dans la configuration pytest.

- [ ] **Step 2: Vérifier l'échec**

Run: `pytest tests/test_capture.py -v`
Expected: FAIL (`ModuleNotFoundError`)

- [ ] **Step 3: Implémenter `capture_steam.py`**

Option `--case public|private`. Les requêtes à essayer :
- Promos : `https://api.steampowered.com/IStoreQueryService/Query/v1/`, paramètres `key` et `input_json` : `{"query":{"start":0,"count":50,"sort":21,"filters":{"released_only":true,"type_filters":{"include_games":true},"price_filters":{"min_discount_percent":50}}},"context":{"language":"french","country_code":"FR"},"data_request":{"include_assets":true,"include_reviews":true,"include_tag_count":20,"include_basic_info":true,"include_all_purchase_options":true}}`
- Bibliothèque : `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/`, paramètres `key`, `steamid`, `include_appinfo=1`, `include_played_free_games=1`, `format=json`
- Détails : `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/`, avec `ids: [{"appid": …}]` et les mêmes `context` et `data_request`

`items_FR.json` contient cinq jeux pris dans les promos et une extension, dont l'identifiant est donné par l'option obligatoire `--dlc-appid` (relevé sur la boutique Steam). Les réponses des bibliothèques privées sont conservées telles quelles par `anonymize`. Les captures ne contiennent ni clé ni SteamID.

- [ ] **Step 4: Vérifier la réussite, puis capturer**

Run: `pytest tests/test_capture.py -v` puis `python scripts/capture_steam.py --case public --dlc-appid <id>` ; rendre le second compte privé ; `python scripts/capture_steam.py --case private --dlc-appid <id>`
Expected: test PASS et sept fichiers JSON

- [ ] **Step 5: Contrôler les captures**

Répondre à chaque question dans `docs/essai-steam.md`, avec le nom exact du champ :
1. Avec un seuil de 70, toutes les remises sont-elles d'au moins 70 ? Le filtre s'appelle-t-il `filters` ou `filter` ?
2. Où sont le total, les articles, le prix final, le prix initial, la remise, la fin de promo et le prix formaté ?
3. FR donne-t-il des euros et US des dollars ?
4. Où sont l'identifiant, le nom, le type, les étiquettes, le pourcentage et le nombre d'avis, l'image ? Quelle adresse de base donne une image qui s'ouvre ?
5. Quelle réponse donnent la bibliothèque publique, la privée avec la clé du serveur, et la privée avec sa propre clé ?

Rechercher la clé et le SteamID dans `tests/fixtures/real/`.
Expected: aucune occurrence

- [ ] **Step 6: Décider, puis commit**

**S'arrêter et prévenir la personne** si les promos filtrées, les prix en euros ou la bibliothèque publique manquent : la spec demande alors de revoir la source. Si seuls des noms diffèrent, corriger les tâches 3 à 5.

```bash
git add server docs
git commit -m "test: captures Steam reelles et constats"
```

---

### Task 3: Lecture des promos

**Files:**
- Create: `models.py`, `deals.py`
- Test: `server/tests/test_deals.py`

**Interfaces:**
- Consumes: `SteamHttp`, `SteamFormatError`, `deals_*.json`
- Produces: `Deal` (dataclass figée) : `appid: int`, `name: str`, `discount_pct: int`, `final_cents: int`, `original_cents: int`, `formatted_price: str`, `ends_at: datetime | None` (UTC)
- Produces: `parse_deal(item: dict) -> Deal | None`
- Produces: `fetch_deals(http: SteamHttp, key: str, country: str = "FR", language: str = "french", min_discount: int = 50, page_size: int = 500, max_items: int = 2000) -> list[Deal]`

- [ ] **Step 1: Écrire les tests**

```python
import json, pathlib, pytest
from soldes.steam.deals import fetch_deals, parse_deal
from soldes.steam.errors import SteamFormatError

def item(appid, pct=75):
    return {"appid": appid, "name": f"Jeu {appid}", "best_purchase_option": {
        "final_price_in_cents": "999", "original_price_in_cents": "3999",
        "discount_pct": pct, "formatted_final_price": "9,99€",
        "active_discounts": [{"discount_end_date": 1796000000}]}}

class Pages:
    def __init__(self, *pages, total):
        self.pages, self.total, self.calls = list(pages), total, 0
    def get_json(self, url, params):
        page = self.pages[self.calls] if self.calls < len(self.pages) else []
        self.calls += 1
        return {"response": {"metadata": {"total_matching_records": self.total}, "store_items": page}}

def test_parse():
    d = parse_deal(item(1))
    assert (d.final_cents, d.original_cents, d.discount_pct) == (999, 3999, 75)
    assert d.ends_at.utcoffset().total_seconds() == 0

@pytest.mark.parametrize("bad", [{}, {"appid": 1, "name": "x"}, item(1, 0),
    {**item(1), "best_purchase_option": {"discount_pct": 80}}])
def test_bad_item_is_skipped(bad):
    assert parse_deal(bad) is None
    assert [d.appid for d in fetch_deals(Pages([bad, item(2)], total=2), "k")] == [2]

def test_threshold_is_enforced_locally():
    got = fetch_deals(Pages([item(1, 69), item(2, 70)], total=2), "k", min_discount=70)
    assert [d.appid for d in got] == [2]

@pytest.mark.parametrize("value", [49, 101])
def test_threshold_bounds(value):
    with pytest.raises(ValueError):
        fetch_deals(Pages(total=0), "k", min_discount=value)

def test_overlapping_pages_are_deduplicated():
    http = Pages([item(1), item(2)], [item(2), item(3)], total=4)
    assert [d.appid for d in fetch_deals(http, "k", page_size=2)] == [1, 2, 3]

def test_stops_on_empty_page_even_if_total_lies():
    http = Pages([item(1)], total=999999)
    fetch_deals(http, "k", page_size=1)
    assert http.calls == 2

def test_max_items():
    assert len(fetch_deals(Pages([item(1), item(2), item(3)], total=3), "k", max_items=2)) == 2

class Raw:
    def __init__(self, body): self.body = body
    def get_json(self, url, params): return self.body

@pytest.mark.parametrize("body", [{}, {"response": {}}, {"response": {"metadata": {"total_matching_records": 5}}}])
def test_unknown_format_raises(body):
    with pytest.raises(SteamFormatError):
        fetch_deals(Raw(body), "k")

def test_all_items_unreadable_raises():
    with pytest.raises(SteamFormatError):
        fetch_deals(Pages([{"appid": 1}], total=1), "k")

@pytest.mark.parametrize("name", ["deals_FR.json", "deals_US.json", "deals_FR_70.json"])
def test_real_capture(name):
    body = json.loads((pathlib.Path(__file__).parent / "fixtures/real" / name).read_text("utf-8"))
    items = body["response"]["store_items"]
    assert items and all(parse_deal(i) is not None for i in items)
```

- [ ] **Step 2: Vérifier l'échec**

Run: `pytest tests/test_deals.py -v`
Expected: FAIL (`ModuleNotFoundError`)

- [ ] **Step 3: Implémenter `Deal`, `parse_deal` et `fetch_deals`**

Requête de la tâche 2, avec les noms constatés. `start` avance de `page_size`. Arrêt sur page vide, `start >= total` ou `max_items` atteint. Un total égal à 0 sans `store_items` rend une liste vide.

- [ ] **Step 4: Vérifier la réussite**

Run: `pytest tests/test_deals.py -v`
Expected: tous les tests PASS

- [ ] **Step 5: Commit**

```bash
git add server
git commit -m "feat: lecture des promos Steam"
```

---

### Task 4: Bibliothèque et choix de la clé

**Files:**
- Create: `library.py`
- Modify: `models.py`
- Test: `server/tests/test_library.py`

**Interfaces:**
- Consumes: `SteamHttp`, `SteamKeyRejected`, `SteamUnavailable`
- Produces: `OwnedGame(appid: int, name: str, playtime_minutes: int)`
- Produces: `LibraryResult(games: tuple[OwnedGame, ...] | None, source: Literal["personal", "server"] | None, personal_key_invalid: bool)`
- Produces: `fetch_library(http: SteamHttp, key: str, steamid: str) -> tuple[OwnedGame, ...] | None` (`None` = inaccessible)
- Produces: `resolve_library(http: SteamHttp, server_key: str, personal_key: str | None, steamid: str) -> LibraryResult`

- [ ] **Step 1: Écrire les tests**

```python
import pytest
from soldes.steam.errors import SteamFormatError, SteamKeyRejected, SteamUnavailable
from soldes.steam.library import fetch_library, resolve_library

PUBLIC = {"response": {"game_count": 1, "games": [{"appid": 620, "name": "Portal 2", "playtime_forever": 90}]}}
HIDDEN = {"response": {}}

class ByKey:
    def __init__(self, **answers): self.answers, self.used = answers, []
    def get_json(self, url, params):
        self.used.append(params["key"])
        answer = self.answers[params["key"]]
        if isinstance(answer, Exception): raise answer
        return answer

def test_private_is_none_but_empty_is_empty():
    assert fetch_library(ByKey(s=HIDDEN), "s", "1") is None
    assert fetch_library(ByKey(s={"response": {"game_count": 0}}), "s", "1") == ()

def test_unknown_format_raises():
    with pytest.raises(SteamFormatError):
        fetch_library(ByKey(s={}), "s", "1")

def test_server_key_by_default():
    r = resolve_library(ByKey(s=PUBLIC), "s", None, "1")
    assert (r.source, r.games[0].playtime_minutes, r.personal_key_invalid) == ("server", 90, False)

def test_personal_key_used_first():
    http = ByKey(p=PUBLIC)
    assert resolve_library(http, "s", "p", "1").source == "personal" and http.used == ["p"]

def test_invalid_personal_key_falls_back_and_is_reported():
    r = resolve_library(ByKey(p=SteamKeyRejected(), s=PUBLIC), "s", "p", "1")
    assert (r.source, r.personal_key_invalid) == ("server", True)

def test_inaccessible():
    r = resolve_library(ByKey(s=HIDDEN), "s", None, "1")
    assert r.games is None and r.source is None

def test_personal_key_without_access_tries_server():
    r = resolve_library(ByKey(p=HIDDEN, s=PUBLIC), "s", "p", "1")
    assert (r.source, r.personal_key_invalid) == ("server", False)

def test_outage_does_not_mark_key_invalid():
    with pytest.raises(SteamUnavailable):
        resolve_library(ByKey(p=SteamUnavailable()), "s", "p", "1")
```

Ajouter `test_real_captures` : après `json.loads`, `library_public.json` et `library_private_own_key.json` donnent des jeux ; `library_private_server_key.json` donne `None`.

- [ ] **Step 2: Vérifier l'échec**

Run: `pytest tests/test_library.py -v`
Expected: FAIL (`ModuleNotFoundError`)

- [ ] **Step 3: Implémenter les types et les deux fonctions**

Adapter la détection de l'inaccessibilité à la réponse capturée. Un rejet de la clé du serveur remonte à l'appelant.

- [ ] **Step 4: Vérifier la réussite**

Run: `pytest tests/test_library.py -v`
Expected: tous les tests PASS

- [ ] **Step 5: Commit**

```bash
git add server
git commit -m "feat: lecture de la bibliotheque avec choix de la cle"
```

---

### Task 5: Étiquettes, avis et images

**Files:**
- Create: `details.py`
- Modify: `models.py`
- Test: `server/tests/test_details.py`

**Interfaces:**
- Consumes: `SteamHttp`, `items_FR.json`
- Produces: `GameInfo(appid: int, tag_ids: tuple[int, ...], review_percent: int | None, review_count: int, image_url: str | None, is_game: bool)`
- Produces: `parse_game_info(item: dict) -> GameInfo | None`
- Produces: `fetch_game_info(http: SteamHttp, key: str, appids: Sequence[int], country: str = "FR", language: str = "french", batch_size: int = 100) -> dict[int, GameInfo]`

- [ ] **Step 1: Écrire les tests**

Les dictionnaires d'entrée reprennent la forme exacte d'un article de `items_FR.json`.

| Test | Assertion |
|---|---|
| `test_real_capture` | chaque article a des `tag_ids` ; `image_url` commence par `https://` |
| `test_no_reviews` | sans bloc d'avis : `review_percent is None`, `review_count == 0` |
| `test_no_image` | sans visuel : `image_url is None` |
| `test_dlc_is_not_game` | article d'extension : `is_game is False` |
| `test_batches` | 250 identifiants donnent 3 appels de 100, 100 et 50 |
| `test_empty_input` | liste vide : `{}` et aucun appel |
| `test_missing_item` | un identifiant absent de la réponse est absent du résultat, sans erreur |

- [ ] **Step 2: Vérifier l'échec**

Run: `pytest tests/test_details.py -v`
Expected: FAIL

- [ ] **Step 3: Implémenter `GameInfo`, `parse_game_info` et `fetch_game_info`**

Utiliser les champs et l'adresse d'image relevés à la tâche 2. Dédoublonner les identifiants.

- [ ] **Step 4: Vérifier la réussite**

Run: `pytest -v`
Expected: toute la suite PASS

- [ ] **Step 5: Commit**

```bash
git add server
git commit -m "feat: etiquettes, avis et images des jeux"
```

---

### Task 6: Rapport de l'essai

**Files:**
- Create: `server/scripts/check_steam.py`
- Modify: `docs/essai-steam.md`
- Test: `server/tests/test_check.py`

**Interfaces:**
- Consumes: `fetch_deals`, `resolve_library`, `fetch_game_info`
- Produces: `summarize(deals: list[Deal], library: LibraryResult, infos: dict[int, GameInfo], min_discount: int) -> dict[str, int]` avec les clés `deals`, `below_threshold`, `owned_in_deals`, `candidates`, `with_tags`, `with_reviews`, `with_image`

- [ ] **Step 1: Écrire le test**

Avec trois promos (appid 1, 2, 3 à 75 %), l'appid 1 possédé, des informations complètes pour 2 et une extension en 3, attendre `deals == 3`, `below_threshold == 0`, `owned_in_deals == 1`, `candidates == 1`, `with_tags == 1`, `with_reviews == 1`, `with_image == 1`. Avec `library.games is None`, attendre `candidates == 0`.

- [ ] **Step 2: Vérifier l'échec**

Run: `pytest tests/test_check.py -v`
Expected: FAIL

- [ ] **Step 3: Implémenter `check_steam.py`**

Un candidat est un jeu non possédé dont `is_game` est vrai. Le script lit les variables de la tâche 2, accepte `--country` et `--min-discount`, affiche le résumé, le nombre d'étiquettes obtenues pour les jeux possédés, trois exemples de prix et la durée.

- [ ] **Step 4: Vérifier avec les vraies données**

Run: `pytest -v`, puis `python scripts/check_steam.py --country FR --min-discount 50`, puis avec `--min-discount 70`, puis avec `--country US`
Expected: tests PASS ; `below_threshold` à 0 ; au moins 50 `candidates` à 50 % ; prix en € pour FR et en $ pour US

- [ ] **Step 5: Comparer et conclure**

Ouvrir cinq jeux sur la boutique Steam et comparer prix, remise et image. Compléter `docs/essai-steam.md` : résultats, devises vérifiées avec leur pays (essayer aussi `GB`, `CH`, `CA`), volume total de promos et plafond `max_items` à retenir, conditions et limites d'usage de l'API à vérifier avant ouverture, puis la décision **continuer** ou **revoir la source**.

- [ ] **Step 6: Commit**

```bash
git add server docs
git commit -m "docs: resultat de l'essai Steam"
```
