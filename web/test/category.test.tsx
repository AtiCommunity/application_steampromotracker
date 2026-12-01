import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Game } from "../../server/src/api.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const ENDED = "2026-12-01T04:00:00.000Z";
const MIX: Game[] = [
  game({ appid: 1, topRated: true, reviewPercent: 85, reviewCount: 900, isNew: true }),
  game({ appid: 2, topRated: true, reviewPercent: 98, reviewCount: 12_500, topDiscount: true, discountPct: 60 }),
  game({ appid: 3, forYou: false, topDiscount: true, discountPct: 90 }),
  game({ appid: 4, topDiscount: true, discountPct: 95, endedAt: ENDED }),
];

async function show(url: string, games: Game[] = MIX, ranked = true, gifts: Game[] = [], taste?: boolean) {
  const context = appDeps({
    "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(taste === undefined ? week("2026-11-30", games, ranked, gifts) : { ...week("2026-11-30", games, ranked, gifts), taste }),
  });
  const view = renderApp(context, url);
  await screen.findByRole("navigation", { name: "Catégories" });
  // Les onglets précèdent la semaine : attendre la fin du chargement.
  await waitFor(() => expect(screen.queryByText("Chargement…")).toBeNull());
  return view;
}
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const tab = (name: string) => within(screen.getByRole("navigation", { name: "Catégories" })).getByRole("link", { name });
const search = () => screen.getByRole("searchbox", { name: "Rechercher un jeu" }) as HTMLInputElement;
const KEPT = "Classé parmi les jeux enregistrés cette semaine-là.";

test.each([
  ["pour-vous", ["Jeu 1", "Jeu 2", "Jeu 4"]],
  ["mieux-notes", ["Jeu 2", "Jeu 1"]],
  ["remises", ["Jeu 3", "Jeu 2", "Jeu 4"]],
  ["nouveautes", ["Jeu 1"]],
])("l'onglet %s montre ses jeux dans l'ordre de la catégorie", async (slug, expected) => {
  await show(`/?categorie=${slug}`);
  expect(names()).toEqual(expected);
  const sort = screen.getByRole("combobox", { name: "Trier" }) as HTMLSelectElement;
  expect(sort.options[sort.selectedIndex]!.textContent).toBe("Ordre de la catégorie");
});

test("une ligne : nom, état, deux prix, remise ; en « Mieux notés », la place et le nombre d'avis", async () => {
  await show("/?categorie=mieux-notes");
  const [first, second] = screen.getAllByRole("listitem");
  expect(first!.querySelector(".row-position")!.textContent).toBe("1");
  expect(second!.querySelector(".row-position")!.textContent).toBe("2");
  expect(first!.textContent).toContain("98 % d'avis positifs");
  expect(first!.querySelector(".row-count")!.textContent!.replace(/\s/g, " ")).toBe("12 500 avis");
  expect(first!.textContent).toContain("-60 %");
  expect(first!.textContent).toContain("4,99€");
  expect(first!.querySelector("s")).toBeTruthy();
  expect(within(second!).getByText("Nouveau")).toBeTruthy();
});

test("la recherche porte sur la catégorie ouverte ; elle repart à zéro d'un onglet à l'autre", async () => {
  const { user } = await show("/?categorie=remises");
  await user.type(search(), "jeu 1");
  expect(screen.getByText("Aucun jeu ne correspond.")).toBeTruthy();
  await user.click(tab("Pour vous"));
  expect(search().value).toBe("");
  expect(names()).toEqual(["Jeu 1", "Jeu 2", "Jeu 4"]);
});

test("ouvrir puis fermer une fiche garde la recherche", async () => {
  const { user } = await show("/?categorie=remises");
  await user.type(search(), "jeu 3");
  await user.click(document.querySelector<HTMLElement>("a[data-appid='3']")!);
  expect(location.search).toBe("?categorie=remises&jeu=3");
  expect(search().value).toBe("jeu 3");
});

test("pas de « Nouveaux seulement » dans Nouveautés", async () => {
  await show("/?categorie=nouveautes");
  expect(screen.queryByRole("checkbox", { name: "Nouveaux seulement" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Masquer les terminées" })).toBeTruthy();
});

test.each([
  ["nouveautes", "Aucune nouveauté cette semaine."],
  ["mieux-notes", "Aucun jeu ne remplit les critères de cette catégorie cette semaine."],
  ["remises", "Aucun jeu ne remplit les critères de cette catégorie cette semaine."],
])("l'onglet vide %s dit pourquoi", async (slug, text) => {
  await show(`/?categorie=${slug}`, [game({ appid: 1 })]);
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByRole("searchbox")).toBeNull();
});

test("semaine sans classement : la mention, dans les deux classements seulement", async () => {
  const { user } = await show("/?categorie=mieux-notes", [game({ appid: 1 })], false);
  expect(screen.getByText(KEPT)).toBeTruthy();
  expect(names()).toEqual(["Jeu 1"]);
  await user.click(tab("Remises"));
  expect(screen.getByText(KEPT)).toBeTruthy();
  await user.click(tab("Pour vous"));
  expect(screen.queryByText(KEPT)).toBeNull();
  await user.click(tab("Nouveautés"));
  expect(screen.queryByText(KEPT)).toBeNull();
});

test("semaine classée : pas de mention", async () => {
  await show("/?categorie=mieux-notes");
  expect(screen.queryByText(KEPT)).toBeNull();
});

test("le clic donne le focus au lien avant d'ouvrir", async () => {
  await show("/?categorie=pour-vous");
  const link = document.querySelector<HTMLAnchorElement>("a[data-appid='2']")!;
  // Safari ne donne pas le focus à un lien cliqué : un clic simple, sans les événements de souris.
  act(() => { link.click(); });
  expect(location.search).toBe("?categorie=pour-vous&jeu=2");
  expect(document.activeElement === link || document.querySelector(".sheet")!.contains(document.activeElement)).toBe(true);
});

/** Simule la largeur de la fenêtre. */
function width(pixels: number) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query, matches: pixels >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity),
    addEventListener() {}, removeEventListener() {},
  }));
}
const preview = () => screen.queryByRole("complementary", { name: "Aperçu du jeu" });
const previewed = () => within(preview()!).getByRole("heading", { level: 2 }).textContent;
const link = (appid: number) => document.querySelector<HTMLAnchorElement>(`a[data-appid="${appid}"]`)!;

test("grand écran : le premier jeu en aperçu sans toucher à l'adresse, puis le jeu choisi sans nouvelle entrée", async () => {
  width(1440);
  const { user } = await show("/?categorie=remises");
  expect(previewed()).toBe("Jeu 3");
  expect(link(3).getAttribute("aria-current")).toBe("true");
  expect(location.search).toBe("?categorie=remises");
  expect(within(preview()!).queryByRole("button", { name: "Fermer" })).toBeNull();
  expect(within(preview()!).getByRole("link", { name: "Voir sur Steam" })).toBeTruthy();
  const length = history.length;
  await user.click(link(2));
  expect(previewed()).toBe("Jeu 2");
  expect(location.search).toBe("?categorie=remises&jeu=2");
  expect(history.length).toBe(length);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.querySelector(".sheet")).toBeNull();
});

test("grand écran : un jeu masqué par la recherche laisse la place au premier affiché ; liste vide, pas d'aperçu", async () => {
  width(1440);
  const { user } = await show("/?categorie=remises&jeu=3");
  await user.type(search(), "jeu 2");
  expect(previewed()).toBe("Jeu 2");
  await user.type(search(), "zzz");
  expect(preview()).toBeNull();
  expect(screen.getByText("Aucun jeu ne correspond.")).toBeTruthy();
});

test("grand écran : un jeu d'une autre catégorie dans l'adresse n'est pas mis en aperçu", async () => {
  width(1440);
  await show("/?categorie=mieux-notes&jeu=3");
  expect(previewed()).toBe("Jeu 2");
  expect(document.querySelector(".sheet")).toBeNull();
});

test("sous 1100 px, et sur l'accueil à toutes les largeurs : la fiche, sans aperçu", async () => {
  width(900);
  await show("/?categorie=remises&jeu=3");
  expect(preview()).toBeNull();
  expect(document.querySelector(".sheet")).toBeTruthy();
  cleanup();
  width(1440);
  await show("/?jeu=3");
  expect(preview()).toBeNull();
  expect(document.querySelector(".sheet")).toBeTruthy();
});

test.each([[1440], [390]])("%s px : un jeu présent deux fois sur l'accueil, fermer rend le focus au lien utilisé", async (pixels) => {
  width(pixels);
  const { user } = await show("/", [game({ appid: 1, topRated: true }), game({ appid: 2, topRated: true })]);
  const twice = [...document.querySelectorAll<HTMLAnchorElement>('a[data-appid="2"]')];
  expect(twice).toHaveLength(2);
  await user.click(twice[1]!);
  await user.click(screen.getByRole("button", { name: "Fermer" }));
  await waitFor(() => expect(document.querySelector(".sheet")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(twice[1]));
});

test("en « Mieux notés », le numéro reste la place dans le classement, malgré la recherche ou le tri", async () => {
  const { user } = await show("/?categorie=mieux-notes");
  const places = () => screen.getAllByRole("listitem").map((li) =>
    `${li.querySelector("h3")!.textContent} : ${li.querySelector(".row-position")!.textContent}`);
  await user.selectOptions(screen.getByRole("combobox", { name: "Trier" }), "discount");
  expect(places()).toEqual(["Jeu 1 : 2", "Jeu 2 : 1"]);
  await user.type(search(), "jeu 1");
  expect(places()).toEqual(["Jeu 1 : 2"]);
});

test("l'onglet « À offrir » montre les jeux possédés en promo, avec la recherche et le tri", async () => {
  const gifts = [game({ appid: 7, forYou: false, discountPct: 80 }), game({ appid: 8, forYou: false, discountPct: 60 })];
  await show("/?categorie=a-offrir", MIX, true, gifts);
  expect(tab("À offrir").getAttribute("aria-current")).toBe("page");
  expect(names()).toEqual(["Jeu 7", "Jeu 8"]);
  expect(screen.getByRole("combobox", { name: "Trier" })).toBeTruthy();
});

test("« À offrir » sans jeu : le message dédié, même quand la semaine a des jeux", async () => {
  await show("/?categorie=a-offrir");
  expect(screen.getByText("Aucun de vos jeux n'est en promo cette semaine.")).toBeTruthy();
});

test("un jeu à offrir s'ouvre par son adresse", async () => {
  await show("/?categorie=a-offrir&jeu=7", MIX, true, [game({ appid: 7, forYou: false })]);
  // La ligne de la liste et la fiche ouverte : l'adresse n'a pas été vidée de son jeu.
  expect((await screen.findAllByRole("heading", { name: "Jeu 7" })).length).toBeGreaterThan(1);
  expect(location.search).toContain("jeu=7");
});

const NO_TASTE = "Pas assez de temps de jeu pour deviner vos goûts : cette liste suit les avis.";

test("« Pour vous » explique quand la liste ne repose pas sur les goûts", async () => {
  await show("/?categorie=pour-vous", MIX, true, [], false);
  expect(screen.getByText(NO_TASTE)).toBeTruthy();
});

test("« Pour vous » ne dit rien quand les goûts parlent", async () => {
  await show("/?categorie=pour-vous", MIX, true, [], true);
  expect(screen.queryByText(NO_TASTE)).toBeNull();
});

test("le message des goûts ne s'affiche pas dans les autres catégories", async () => {
  await show("/?categorie=mieux-notes", MIX, true, [], false);
  expect(screen.queryByText(NO_TASTE)).toBeNull();
});

test("chaque ligne de liste montre toutes les étiquettes du jeu", async () => {
  await show("/?categorie=pour-vous", [game({ appid: 1, tags: ["Roguelike", "Action", "Pixel Art"] }), game({ appid: 2 })]);
  const list = screen.getByRole("list", { name: "Étiquettes" });
  expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Roguelike", "Action", "Pixel Art"]);
  // Un jeu sans étiquette n'affiche pas de liste vide.
  expect(screen.getAllByRole("list", { name: "Étiquettes" })).toHaveLength(1);
});
