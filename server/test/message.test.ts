import { expect, test } from "vitest";
import { digestMessage, testMessage } from "../src/push/message.ts";

const g = (name: string, discount: number) => ({ name, discount });

test("résumé : une ligne par rubrique, goûts d'abord, deux jeux nommés puis +N", () => {
  const message = JSON.parse(digestMessage("fr", {
    taste: [g("Hades", 50), g("Celeste", 75), g("A", 10), g("B", 20), g("C", 30)],
    wishlist: [g("Hollow Knight", 40)],
    follow: [g("Portal 2", 90)],
  }));
  expect(message.title).toBe("Steam Promo Tracker");
  expect(message.body).toBe([
    "🎯 Pour vous : Hades −50 %, Celeste −75 %, +3",
    "❤️ Liste de souhaits : Hollow Knight −40 %",
    "⭐ Suivis : Portal 2 −90 %",
  ].join("\n"));
  expect(message.url).toBe("/?categorie=pour-vous");
});

test("résumé : les rubriques vides sont omises, l'adresse suit la première ligne", () => {
  const message = JSON.parse(digestMessage("fr", { taste: [], wishlist: [], follow: [g("Portal 2", 90)] }));
  expect(message.body).toBe("⭐ Suivis : Portal 2 −90 %");
  expect(message.url).toBe("/?categorie=suivis");
  expect(JSON.parse(digestMessage("fr", { taste: [], wishlist: [g("X", 5)], follow: [] })).url).toBe("/?categorie=mes-envies");
});

test("résumé en anglais", () => {
  const message = JSON.parse(digestMessage("en", { taste: [g("Hades", 50)], wishlist: [], follow: [] }));
  expect(message.body).toBe("🎯 For you: Hades −50%");
});

test("notification de test : exemple fictif au format du résumé, avec la mention", () => {
  const fr = JSON.parse(testMessage("fr"));
  expect(fr.body).toContain("🎯 Pour vous :");
  expect(fr.body.split("\n").pop()).toBe("Exemple fictif : ceci est une notification de test.");
  expect(fr.url).toBe("/");
  expect(JSON.parse(testMessage("en")).body.split("\n").pop()).toBe("Fake example: this is a test notification.");
});

test("résumé : rubriques du site après les rubriques personnelles, +N d'après le total", () => {
  const message = JSON.parse(digestMessage("fr", {
    taste: [], wishlist: [], follow: [g("Portal 2", 90)],
    site: {
      news: { games: [g("Pacific Drive", 30), g("Dave", 20)], total: 20 },
      discounts: { games: [g("Dishonored", 90)], total: 1 },
      ending: { games: [], total: 0 },
    },
  }));
  expect(message.body).toBe([
    "⭐ Suivis : Portal 2 −90 %",
    "🆕 Nouveautés : Pacific Drive −30 %, Dave −20 %, +18",
    "🔥 Grosses remises : Dishonored −90 %",
  ].join("\n"));
});

test("résumé : sans rubrique personnelle, l'adresse est celle de la première rubrique du site", () => {
  const message = JSON.parse(digestMessage("en", { taste: [], wishlist: [], follow: [],
    site: { ending: { games: [g("X", 5)], total: 1 } } }));
  expect(message.body).toBe("⏳ Last days: X −5%");
  expect(message.url).toBe("/?categorie=derniers-moments");
});
