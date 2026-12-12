import "@fontsource-variable/figtree";
import { createRoot } from "react-dom/client";
import { createApi } from "./api/client.ts";
import { App, type AppDeps } from "./App.tsx";
import { browserLive } from "./data/useLive.ts";
import { createInstaller } from "./device/install.ts";
import { browserPushEnv, createPushDevice } from "./device/push.ts";
import { browserStorage, createStore } from "./device/store.ts";
import { createVisitorPrefs } from "./device/visitor.ts";
import "./styles/tokens.css";
import "./styles/app.css";

const deps: AppDeps = {
  api: createApi((input, init) => fetch(input, init)),
  store: createStore(browserStorage()),
  push: createPushDevice(browserPushEnv()),
  installer: createInstaller(window, () => matchMedia("(display-mode: standalone)").matches
    || (navigator as { standalone?: boolean }).standalone === true),
  visitor: createVisitorPrefs(browserStorage(), () => new Date()),
  language: (navigator.languages?.length ? navigator.languages : [navigator.language]).join(","),
  live: browserLive,
  now: () => new Date(),
  assign: (url) => location.assign(url),
};

// Les statistiques (réservées à l'administrateur) vivent hors de l'application : ni session, ni service worker, ni stockage local.
const adminPage = location.pathname === "/admin" || document.querySelector("meta[name=spt-admin]") !== null;
if (adminPage) {
  void import("./views/Admin.tsx").then(({ Admin }) =>
    createRoot(document.getElementById("root")!).render(<Admin api={deps.api} language={deps.language} />));
} else {
  createRoot(document.getElementById("root")!).render(<App deps={deps} />);
}

// Dès le démarrage : sans lui, pas d'ouverture hors connexion. En développement, il échoue sans effet.
if (!adminPage && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
