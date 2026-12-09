import type { ComponentProps } from "react";
import type { ListSort } from "../../server/src/api.ts";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FilterPanel, activeFilters } from "../src/components/FilterPanel.tsx";
import { DEFAULT_LIST_QUERY, NATURAL_DIRECTION } from "../src/data/useList.ts";
import { PriceFilter } from "../src/components/PriceFilter.tsx";
import { TagPicker } from "../src/components/TagPicker.tsx";
import { translator } from "../src/i18n/index.ts";

afterEach(cleanup);
const t = translator("fr");
const TAGS = [7, 9, 11, 13].map((id, i) => ({ id, name: `Étiquette ${id}`, count: 40 - i }));

test("TagPicker : les étiquettes montrent nom et nombre de jeux et se cochent", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<TagPicker tags={TAGS} selected={[9]} disabled={false} t={t} onChange={onChange} />);
  expect(screen.getByRole("button", { name: "Étiquette 9 (39)", pressed: true })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Étiquette 7 (40)" }));
  expect(onChange).toHaveBeenCalledWith([9, 7]);
  await user.click(screen.getByRole("button", { name: "Étiquette 9 (39)" }));
  expect(onChange).toHaveBeenLastCalledWith([]);
});

test("TagPicker : trois au plus, les autres se désactivent ; tout est désactivé hors connexion", () => {
  const view = render(<TagPicker tags={TAGS} selected={[7, 9, 11]} disabled={false} t={t} onChange={() => {}} />);
  expect((screen.getByRole("button", { name: /^Étiquette 13/ }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: /^Étiquette 7/ }) as HTMLButtonElement).disabled).toBe(false);
  view.rerender(<TagPicker tags={TAGS} selected={[]} disabled t={t} onChange={() => {}} />);
  expect((screen.getByRole("button", { name: /^Étiquette 13/ }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("searchbox", { name: "Chercher une étiquette" }) as HTMLInputElement).disabled).toBe(true);
});

test("TagPicker : la recherche filtre la liste mais les étiquettes choisies restent retirables", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<TagPicker tags={TAGS} selected={[9]} disabled={false} t={t} onChange={onChange} />);
  await user.type(screen.getByRole("searchbox", { name: "Chercher une étiquette" }), "11");
  expect(screen.queryByRole("button", { name: /^Étiquette 7 / })).toBeNull();
  expect(screen.getByRole("button", { name: /^Étiquette 11 / })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Retirer Étiquette 9" }));
  expect(onChange).toHaveBeenCalledWith([]);
});

test("TagPicker : chargement, erreur et liste vide disent ce qui se passe", () => {
  const view = render(<TagPicker tags={[]} selected={[]} disabled={false} loading t={t} onChange={() => {}} />);
  expect(screen.getByRole("status")).toBeTruthy();
  view.rerender(<TagPicker tags={[]} selected={[]} disabled={false} error="offline" t={t} onChange={() => {}} />);
  expect(screen.getByRole("alert")).toBeTruthy();
  view.rerender(<TagPicker tags={[]} selected={[]} disabled={false} t={t} onChange={() => {}} />);
  expect(screen.getByText("Aucune étiquette cette semaine.")).toBeTruthy();
});

test("PriceFilter : une valeur entière devient des centimes, le champ vide retire le filtre", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  const view = render(<PriceFilter value={null} currency="€" disabled={false} t={t} onChange={onChange} />);
  const field = screen.getByRole("spinbutton", { name: "Prix maximum (€)" }) as HTMLInputElement;
  await user.type(field, "10");
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith(1000));
  expect(onChange).toHaveBeenCalledTimes(1);
  view.rerender(<PriceFilter value={1000} currency="€" disabled={false} t={t} onChange={onChange} />);
  expect(field.value).toBe("10");
  await user.clear(field);
  await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith(null));
});

test("PriceFilter : zéro et les valeurs négatives ne sont pas envoyés", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<PriceFilter value={null} currency="$" disabled={false} t={t} onChange={onChange} />);
  await user.type(screen.getByRole("spinbutton", { name: "Prix maximum ($)" }), "0");
  await new Promise((r) => setTimeout(r, 450));
  expect(onChange).not.toHaveBeenCalled();
});

// --- FilterPanel ---

const QUERY = { ...DEFAULT_LIST_QUERY };
const WEEK_TAGS = { tags: TAGS, loading: false, error: null };
const SORTS_ALL: ListSort[] = ["recommended", "discount", "price", "reviews", "name"];
function panel(over: Partial<ComponentProps<typeof FilterPanel>> = {}) {
  const props: ComponentProps<typeof FilterPanel> = {
    query: QUERY, show: "all", shows: ["all", "news", "gifts"], sorts: SORTS_ALL,
    discount: { value: 50, busy: false, disabled: false, onChange: vi.fn() }, currency: "€", tags: WEEK_TAGS, disabled: false, t,
    onQuery: vi.fn(), onShow: vi.fn(), onTagsWanted: vi.fn(), ...over,
  };
  return { props, ...render(<FilterPanel {...props} />) };
}

test("activeFilters compte Afficher, étiquettes et prix, pas la remise ni la lettre", () => {
  expect(activeFilters(QUERY, "all")).toBe(0);
  expect(activeFilters({ ...QUERY, tags: [7, 9], maxPrice: 500, letter: "A", search: "x" }, "news")).toBe(4);
  expect(activeFilters(QUERY, null)).toBe(0);
});

test("FilterPanel : cinq sections repliables, les étiquettes sont demandées à l'affichage", () => {
  const { props } = panel();
  for (const name of ["Afficher", "Trier", "Remise minimale", "Prix maximum (€)", "Étiquettes"]) expect(screen.getByText(name, { selector: "summary" })).toBeTruthy();
  expect(props.onTagsWanted).toHaveBeenCalled();
});

test("FilterPanel : sans remise ni Afficher, ces sections n'existent pas", () => {
  panel({ discount: null, show: null });
  expect(screen.queryByText("Remise minimale", { selector: "summary" })).toBeNull();
  expect(screen.queryByText("Afficher", { selector: "summary" })).toBeNull();
});

test("FilterPanel : la remise se choisit par palier et le choix est ignoré tant qu'un enregistrement est en cours", async () => {
  const user = userEvent.setup();
  const discount = { value: 50, busy: false, disabled: false, onChange: vi.fn() };
  const view = render(<FilterPanel query={QUERY} show="all" shows={["all"]} sorts={SORTS_ALL} discount={discount} currency="€" tags={WEEK_TAGS}
    disabled={false} t={t} onQuery={() => {}} onShow={() => {}} onTagsWanted={() => {}} />);
  expect(screen.getByRole("button", { name: "50 % et plus", pressed: true })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "75 % et plus" }));
  expect(discount.onChange).toHaveBeenCalledWith(75);
  discount.onChange.mockClear();
  view.rerender(<FilterPanel query={QUERY} show="all" shows={["all"]} sorts={SORTS_ALL} discount={{ ...discount, busy: true }} currency="€" tags={WEEK_TAGS}
    disabled={false} t={t} onQuery={() => {}} onShow={() => {}} onTagsWanted={() => {}} />);
  await user.click(screen.getByRole("button", { name: "75 % et plus" }));
  expect(discount.onChange).not.toHaveBeenCalled();
});

test("FilterPanel : trier applique le sens naturel, le sens se change à part, Afficher prévient le parent", async () => {
  const user = userEvent.setup();
  const { props } = panel({ show: "all" });
  await user.selectOptions(screen.getByRole("combobox", { name: "Trier" }), "price");
  expect(props.onQuery).toHaveBeenLastCalledWith({ ...QUERY, sort: "price", direction: NATURAL_DIRECTION.price });
  cleanup();
  const priced = { ...QUERY, sort: "price" as const, direction: "asc" as const };
  const second = panel({ query: priced });
  await user.click(screen.getByRole("button", { name: "Décroissant" }));
  expect(second.props.onQuery).toHaveBeenLastCalledWith({ ...priced, direction: "desc" });
  cleanup();
  const third = panel({ show: "all" });
  await user.click(screen.getByRole("button", { name: "Dernières nouveautés" }));
  expect(third.props.onShow).toHaveBeenCalledWith("news");
});

test("FilterPanel : « Effacer les filtres » remet Afficher, étiquettes et prix, sans toucher recherche, lettre ni remise", async () => {
  const user = userEvent.setup();
  const query = { ...QUERY, search: "zel", letter: "Z", tags: [7], maxPrice: 900 };
  const { props } = panel({ query, show: "news" });
  await user.click(screen.getByRole("button", { name: "Effacer les filtres" }));
  expect(props.onShow).toHaveBeenCalledWith("all");
  expect(props.onQuery).toHaveBeenCalledWith({ ...query, tags: [], maxPrice: null });
  expect(props.discount!.onChange).not.toHaveBeenCalled();
});

test("FilterPanel : désactivé en entier", () => {
  panel({ disabled: true });
  for (const b of screen.getAllByRole("button")) expect((b as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("combobox", { name: "Trier" }) as HTMLSelectElement).disabled).toBe(true);
});
