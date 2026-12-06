/**
 * `findBy…` et `waitFor` rendent la main dès que l'écran change, parfois avant que React ait lancé
 * les effets de ce rendu (écoute du réseau, du stockage, abonnements). Sur une machine chargée, un
 * test agissait alors avant eux. React les planifie avec `setImmediate` : passer à notre tour par là,
 * après lui, les laisse s'exécuter.
 */
import { configure, getConfig } from "@testing-library/react";

// Gardé avant qu'un test ne remplace les minuteries.
const nextTurn = globalThis.setImmediate;
const original = getConfig().asyncWrapper;

configure({
  asyncWrapper: async (callback) => {
    const result = await original(callback);
    await new Promise<void>((resolve) => nextTurn(resolve));
    return result;
  },
});

// jsdom ne lit aucune vidéo : ces deux méthodes n'y sont pas faites.
if (typeof HTMLMediaElement !== "undefined") {
  HTMLMediaElement.prototype.load = () => {};
  HTMLMediaElement.prototype.play = () => Promise.resolve();
}
