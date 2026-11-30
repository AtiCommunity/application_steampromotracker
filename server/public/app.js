// Page d'essai : remplacée par l'application React au plan suivant.
// Tout texte reçu est inséré par textContent.
const $ = (id) => document.getElementById(id);
const say = (text) => { $("message").textContent = text; };

async function api(method, url, body) {
  const response = await fetch(url, {
    method,
    ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, data };
}

const MESSAGES = {
  too_many_requests: "Trop d'essais : attendez une minute.",
  invalid_code: "Code refusé : vérifiez-le ou demandez-en un nouveau.",
  signup_expired: "Délai dépassé : reconnectez-vous avec Steam.",
  unsupported_push_service: "Le service de notification de ce navigateur n'est pas pris en charge.",
};
const describe = (data) => MESSAGES[data.error] ?? "La demande a échoué. Réessayez.";

const FAILURES = {
  steam_unavailable: "Steam ne répondait pas",
  steam_key_rejected: "Steam a refusé la clé d'API du serveur",
  steam_format: "la réponse de Steam n'a pas été comprise",
  library_inaccessible: "votre bibliothèque est inaccessible (profil privé ?)",
  internal: "erreur du serveur",
};
const date = (iso) => new Date(iso).toLocaleString("fr-FR");

function show(...ids) {
  for (const id of ["login", "signup", "account"]) $(id).hidden = !ids.includes(id);
}

async function showWeek() {
  const { ok, data } = await api("GET", "/api/weeks");
  if (!ok) return say(describe(data));
  const lines = [];
  if (data.lastFailure) lines.push(`Dernière collecte en échec : ${FAILURES[data.lastFailure.reason] ?? "erreur"}.`);
  if (data.libraryWarning) lines.push(`Bibliothèque lue le ${date(data.libraryWarning.readAt)} : lecture récente impossible.`);
  lines.push(data.lastSuccessAt ? `Liste du ${date(data.lastSuccessAt)}.` : "Pas encore de liste : la première collecte peut prendre une minute.");
  $("week-state").textContent = lines.join(" ");
  $("games").replaceChildren();
  if (!data.weeks[0]) return;
  const week = await api("GET", `/api/weeks/${data.weeks[0].weekStart}`);
  if (!week.ok) return say(describe(week.data));
  $("games").replaceChildren(...week.data.games.map(gameItem));
}

function gameItem(game) {
  const item = document.createElement("li");
  if (game.imageUrl) {
    const image = document.createElement("img");
    image.src = game.imageUrl;
    image.alt = "";
    image.width = 460;
    image.height = 215;
    image.loading = "lazy";
    item.append(image);
  }
  const link = document.createElement("a");
  link.href = game.storeUrl;
  link.rel = "noopener noreferrer";
  link.target = "_blank";
  link.textContent = game.name;
  const details = document.createElement("div");
  const flags = [game.isNew ? "nouveau" : "", game.endedAt ? "terminée" : ""].filter(Boolean).join(", ");
  details.textContent = `-${game.discountPct} % : ${game.formattedPrice}${flags ? ` (${flags})` : ""}`;
  item.append(link, details);
  return item;
}

// --- Notifications ---

function missingCapability() {
  if (!window.isSecureContext) return "Les notifications exigent une adresse HTTPS.";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "Ce navigateur ne propose pas les notifications web (sur iPhone, il faut d'abord ajouter le site à l'écran d'accueil).";
  }
  if (Notification.permission === "denied") {
    return "Les notifications sont bloquées pour ce site : autorisez-les dans les réglages du navigateur.";
  }
  return null;
}

const keyBytes = (key) =>
  Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

let endpoint = null;

async function saveSubscription(subscription) {
  const { endpoint: url, keys } = subscription.toJSON();
  const result = await api("PUT", "/api/push/subscription", { endpoint: url, keys: { p256dh: keys.p256dh, auth: keys.auth } });
  if (!result.ok) throw new Error(describe(result.data));
  endpoint = url;
}

function pushState(text) {
  $("push-state").textContent = text;
  $("push-enable").hidden = endpoint !== null || missingCapability() !== null;
  $("push-test").hidden = endpoint === null;
}

async function initPush() {
  endpoint = null;
  const missing = missingCapability();
  if (missing) return pushState(missing);
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    // Rattache l'abonnement existant à la session en cours.
    if (subscription && Notification.permission === "granted") await saveSubscription(subscription);
  } catch {
    // L'activation reste possible par le bouton.
  }
  pushState(endpoint ? "Notifications activées sur cet appareil." : "Notifications non activées.");
}

async function enablePush() {
  try {
    // Demandée dès l'appui : certains navigateurs refusent une demande différée.
    if ((await Notification.requestPermission()) !== "granted") {
      return pushState(missingCapability() ?? "Autorisation non accordée.");
    }
    const { data } = await api("GET", "/api/push/public-key");
    await navigator.serviceWorker.register("/sw.js");
    const registration = await navigator.serviceWorker.ready;
    const options = { userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) };
    let subscription;
    try {
      subscription = await registration.pushManager.subscribe(options);
    } catch (error) {
      const old = await registration.pushManager.getSubscription();
      if (!old) throw error;
      // Abonnement créé avec une autre clé de serveur.
      await old.unsubscribe();
      subscription = await registration.pushManager.subscribe(options);
    }
    await saveSubscription(subscription);
    pushState("Notifications activées sur cet appareil.");
  } catch (error) {
    pushState(`Activation impossible : ${error.message}`);
  }
}

async function testPush() {
  const { ok, data } = await api("POST", "/api/push/test", { endpoint });
  if (data.result === "sent") return pushState("Notification de test envoyée.");
  if (data.result === "gone" || data.error === "unknown_subscription") {
    endpoint = null;
    return pushState("Cet abonnement n'est plus valable : réactivez les notifications.");
  }
  pushState(ok ? "Le service de notification n'a pas accepté l'envoi." : describe(data));
}

// --- Démarrage ---

async function load() {
  const { status, ok, data } = await api("GET", "/api/me");
  if (status === 401) {
    return show("login", ...(new URLSearchParams(location.search).has("inscription") ? ["signup"] : []));
  }
  if (!ok) return say(describe(data));
  show("account");
  $("who").textContent = `Connecté : ${data.personaName ?? data.steamid}. Pays ${data.country}, remise minimale ${data.minDiscount} %.`;
  await Promise.all([showWeek(), initPush()]);
}

$("signup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const result = await api("POST", "/api/signup", { code: $("code").value });
  if (!result.ok) return say(describe(result.data));
  history.replaceState(null, "", "/");
  say("Compte créé.");
  await load();
});
$("logout").addEventListener("click", async () => {
  await api("POST", "/api/logout");
  location.assign("/");
});
$("refresh").addEventListener("click", showWeek);
$("push-enable").addEventListener("click", enablePush);
$("push-test").addEventListener("click", testPush);

const error = new URLSearchParams(location.search).get("erreur");
if (error === "connexion") say("La connexion avec Steam n'a pas abouti. Recommencez.");
if (error === "compte") say("Ce compte est désactivé.");
load().catch(() => say("Serveur injoignable."));
