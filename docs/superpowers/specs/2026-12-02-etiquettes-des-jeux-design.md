# Étiquettes des jeux — conception courte

**But** : voir d'un coup d'œil quel type de jeu est proposé. Demandé par l'utilisateur, dans la 1.0, « toutes les étiquettes ».

**Approches** : (1) noms lus par le serveur dans la table d'étiquettes de Steam, gardés en base, ajoutés aux jeux envoyés — retenue ; (2) dictionnaire écrit à la main dans l'application — rejeté (des centaines d'étiquettes, jamais à jour) ; (3) genres larges seulement — rejeté : l'utilisateur veut les étiquettes de la boutique.

**Conception**
- `server/src/steam/tags.ts` : `fetchTagNames(http, key, language)` appelle `IStoreService/GetTagList/v1` (seul fichier à parler à Steam) ; une liste vide est une erreur de format.
- Table `tags (language, id, name, read_at)` ; deux langues, `french` et `english`, relues au plus une fois par jour, au moment du relevé du catalogue ; un échec n'arrête pas le relevé (les noms gardés restent).
- `Game.tags: string[]` : tous les noms des étiquettes du jeu (jusqu'à 20, dans l'ordre de Steam, le plus votées d'abord), dans la langue du compte ; une étiquette sans nom connu est omise.
- Application : sous le nom dans les listes (toutes, limitées à deux lignes par la mise en page), liste complète dans la fiche et l'aperçu. Les tuiles de l'accueil ne changent pas.

**Non vérifié ici** : la forme réelle de la réponse de Steam (appel non lancé : l'utilisateur le verra sur le VPS).
