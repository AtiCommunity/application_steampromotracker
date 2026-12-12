import { expect, test } from "vitest";
import type { ApiErrorCode, FailureReason, Locale } from "../../server/src/api.ts";
import { LOCALE_CODES } from "../../server/src/locales.ts";
import { en } from "../src/i18n/en.ts";
import { fr, type MessageKey } from "../src/i18n/fr.ts";
import { loadDictionary, translator } from "../src/i18n/index.ts";

const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("les deux dictionnaires ont les mêmes clés, sans texte vide, avec les mêmes paramètres", () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
  for (const key of Object.keys(fr) as MessageKey[]) {
    expect(fr[key].trim(), key).not.toBe("");
    expect(en[key].trim(), key).not.toBe("");
    expect(holes(en[key]), key).toEqual(holes(fr[key]));
  }
});

const ERRORS: Record<ApiErrorCode | "offline" | "unreachable", true> = {
  invalid_request: true, too_many_requests: true, internal: true, not_signed_in: true, bad_origin: true,
  not_found: true, invalid_key_format: true,
  unsupported_push_service: true, unknown_subscription: true, too_many_marks: true, offline: true, unreachable: true,
};
const FAILURES: Record<FailureReason, true> = {
  steam_unavailable: true, steam_key_rejected: true, steam_format: true, library_inaccessible: true, internal: true,
};

test("chaque code d'erreur et chaque raison d'échec a son message", () => {
  for (const code of Object.keys(ERRORS)) expect(fr).toHaveProperty([`error.${code}`]);
  for (const reason of Object.keys(FAILURES)) expect(fr).toHaveProperty([`failure.${reason}`]);
});

test("les paramètres sont remplacés ; un paramètre manquant reste visible", () => {
  const t = translator("fr");
  expect(t("week.title", { date: "30 novembre 2026" })).toBe("Semaine du 30 novembre 2026");
  expect(t("week.title")).toBe("Semaine du {date}");
});

test("aucun texte ne parle de « l'application » ni de « the app »", () => {
  for (const [lang, dict] of [["fr", fr], ["en", en]] as const) {
    for (const [key, text] of Object.entries(dict)) {
      expect(text, `${lang} ${key}`).not.toMatch(/l'application/i);
      expect(text, `${lang} ${key}`).not.toMatch(/\bthe app\b/i);
    }
  }
});

test("la suppression dit que Steam n'est pas touché", () => {
  expect(fr["settings.deleteIntro"]).toContain("Steam n'est pas touché");
  expect(fr["settings.deleteWarning"]).toContain("Steam n'est pas touché");
  expect(en["settings.deleteIntro"]).toContain("Steam account is not affected");
  expect(en["settings.deleteWarning"]).toContain("Steam account is not affected");
});

const LANGS = import.meta.glob<{ default: Record<string, string> }>("../src/i18n/langs/*.ts", { eager: true });

test("chaque langue ajoutée a un code connu, des clés connues, des textes non vides et les mêmes paramètres que le français", () => {
  for (const [path, module] of Object.entries(LANGS)) {
    const code = path.split("/").pop()!.replace(/\.ts$/, "");
    expect(LOCALE_CODES, code).toContain(code);
    for (const [key, text] of Object.entries(module.default)) {
      expect(fr, `${code} : ${key}`).toHaveProperty([key]);
      expect(text.trim(), `${code} : ${key}`).not.toBe("");
      expect(holes(text), `${code} : ${key}`).toEqual(holes(fr[key as MessageKey]));
    }
  }
});

test("une langue ajoutée se charge à la demande ; une langue sans fichier retombe sur l'anglais", async () => {
  await loadDictionary("de");
  expect(translator("de")("nav.home")).toBe("Start");
  expect(translator("de")("admin.title")).toBe(en["admin.title"]);
  const sansFichier = "xx" as Locale; // aucune langue réelle : le test ne dépend pas des langues déjà traduites
  await loadDictionary(sansFichier);
  expect(translator(sansFichier)("nav.home")).toBe(en["nav.home"]);
});
