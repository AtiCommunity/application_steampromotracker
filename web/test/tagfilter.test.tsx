import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { PriceFilter } from "../src/components/PriceFilter.tsx";
import { TagFilter } from "../src/components/TagFilter.tsx";
import { translator } from "../src/i18n/index.ts";

afterEach(cleanup);
const t = translator("fr");
const TAGS = [7, 9, 11, 13].map((id, i) => ({ id, name: `Étiquette ${id}`, count: 40 - i }));

test("TagFilter : le bouton annonce le nombre choisi, la liste montre nom et nombre de jeux", async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<TagFilter tags={TAGS} selected={[9]} disabled={false} t={t} onChange={onChange} />);
  const button = screen.getByRole("button", { name: "Étiquettes (1)" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await user.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("button", { name: "Étiquette 9 (39)" }).getAttribute("aria-pressed")).toBe("true");
  await user.click(screen.getByRole("button", { name: "Étiquette 7 (40)" }));
  expect(onChange).toHaveBeenCalledWith([9, 7]);
  await user.click(screen.getByRole("button", { name: "Étiquette 9 (39)" }));
  expect(onChange).toHaveBeenLastCalledWith([]);
});

test("TagFilter : trois au plus, les autres cases se désactivent ; désactivé en entier hors connexion", async () => {
  const user = userEvent.setup();
  const view = render(<TagFilter tags={TAGS} selected={[7, 9, 11]} disabled={false} t={t} onChange={() => {}} />);
  await user.click(screen.getByRole("button", { name: "Étiquettes (3)" }));
  expect((screen.getByRole("button", { name: /^Étiquette 13/ }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: /^Étiquette 7/ }) as HTMLButtonElement).disabled).toBe(false);
  view.rerender(<TagFilter tags={TAGS} selected={[]} disabled t={t} onChange={() => {}} />);
  expect((screen.getByRole("button", { name: "Étiquettes (0)" }) as HTMLButtonElement).disabled).toBe(true);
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
