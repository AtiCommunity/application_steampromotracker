import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { ConfigError, loadConfig } from "../src/config.ts";

// Ces fichiers sont aussi copiés dans l'image de test.
const read = (name: string) => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8");

/** Texte de chaque service de compose.yaml. */
function services(): Record<string, string> {
  const section = read("compose.yaml").split(/^services:$/m)[1]!.split(/^(?=\S)/m)[0]!;
  const blocks = section.split(/^(?=  [a-z][\w-]*:$)/m).slice(1);
  return Object.fromEntries(blocks.map((b) => [b.trim().split(":")[0]!, b]));
}

const envExample = () => read(".env.example").split("\n").filter((l) => l !== "" && !l.startsWith("#"));

test("seul caddy publie des ports", () => {
  const all = services();
  expect(Object.keys(all)).toEqual(expect.arrayContaining(["db", "server", "caddy", "tests", "steam", "db-test"]));
  expect(Object.keys(all).filter((name) => /^\s+(ports:|network_mode:)/m.test(all[name]!))).toEqual(["caddy"]);
});

test("base conservée au bon endroit ; serveur sans privilèges ; seuls trois services démarrent seuls", () => {
  const all = services();
  expect(all["db"]).toContain("pgdata:/var/lib/postgresql");
  expect(all["server"]).toContain("cap_drop: [ALL]");
  expect(all["server"]).toContain("no-new-privileges:true");
  expect(all["server"]).toContain("target: server");
  expect(Object.keys(all).filter((n) => !all[n]!.includes("profiles:"))).toEqual(["db", "server", "caddy"]);
  const stage = read("Dockerfile").split(/^FROM /m).find((s) => s.split("\n")[0]!.endsWith(" AS server"))!;
  expect(stage).toContain("--omit=dev");
  expect(stage).toMatch(/^USER node$/m);
  expect(stage).not.toContain("server/test");
});

test(".env.example ne contient aucune valeur", () => {
  expect(envExample().length).toBeGreaterThan(0);
  for (const line of envExample()) expect(line).toMatch(/^[A-Z_]+=$/);
});

test(".env est ignoré par Git et par Docker", () => {
  expect(read(".gitignore").split("\n")).toContain(".env");
  const rules = read(".dockerignore").split("\n");
  expect(rules[rules.findIndex((r) => r === "*")]).toBe("*");
  expect(rules).toContain("**/.env*");
  expect(rules.filter((r) => r.startsWith("!") && r.includes(".env"))).toEqual(["!.env.example"]);
});

test("chaque variable obligatoire est fournie au serveur et documentée", () => {
  const env: Record<string, string> = {};
  const pair = generateVAPIDKeys();
  const valid: Record<string, string> = {
    BASE_URL: "https://x.test", DATABASE_URL: "postgres://x", STEAM_SERVER_KEY: "k",
    ENCRYPTION_KEY: `${"A".repeat(43)}=`, VAPID_PUBLIC_KEY: pair.publicKey, VAPID_PRIVATE_KEY: pair.privateKey,
  };
  const required: string[] = [];
  for (;;) {
    try {
      loadConfig(env);
      break;
    } catch (error) {
      const name = (error as ConfigError).message.split(" : ")[1]!;
      required.push(name);
      env[name] = valid[name]!;
    }
  }
  expect(required).toHaveLength(6);
  const server = services()["server"]!;
  const documented = envExample().map((l) => l.slice(0, -1));
  for (const name of required) expect(server, name).toContain(`      ${name}: `);
  for (const name of required.filter((n) => n !== "DATABASE_URL")) expect(documented).toContain(name);
  expect(documented).toEqual(expect.arrayContaining(["SITE_ADDRESS", "POSTGRES_PASSWORD"]));
});

test("caddy sert le domaine, compresse tout sauf le flux d'événements, et relaie vers le serveur", () => {
  const caddy = read("deploy/Caddyfile");
  expect(caddy).toMatch(/^\{\$SITE_ADDRESS\}, \{\$ADMIN_HOST:admin\.localhost\} \{$/m);
  // Le flux (SSE) : relayé sans compression ni mise en mémoire tampon.
  expect(caddy).toMatch(/@flux path \/api\/events\n\thandle @flux \{\n\t\treverse_proxy server:3000 \{\n\t\t\tflush_interval -1\n\t\t\}\n\t\}/);
  // Le reste : zstd puis gzip.
  expect(caddy).toMatch(/\thandle \{\n\t\tencode zstd gzip\n\t\treverse_proxy server:3000 \{\n\t\t\tflush_interval -1\n\t\t\}\n\t\}/);
  expect(caddy.match(/encode /g)).toHaveLength(1);
});

test("les bases attendent le réseau avant de se dire prêtes (pas la base provisoire)", () => {
  for (const name of ["db", "db-test"]) {
    expect(services()[name], name).toContain('"pg_isready", "-h", "127.0.0.1"');
  }
});

test("le guide ne prend pas un .env vide ou incomplet pour un .env prêt", () => {
  expect(read("docs/serveur.md")).toContain("grep -q '^POSTGRES_PASSWORD=.' .env");
});

test("le guide ne laisse jamais le terminal en umask 077", () => {
  const lines = read("docs/serveur.md").split("\n").map((l) => l.trim());
  expect(lines.filter((l) => l.startsWith("umask"))).toEqual([]);
  expect(lines.filter((l) => l.startsWith("(umask 077;"))).toHaveLength(4);
});

test("les images restent lisibles même si les fichiers de la machine ne le sont que par leur propriétaire", () => {
  const stages = read("Dockerfile").split(/^FROM /m).filter((s) => /^(\S+) AS (server|test)$/.test(s.split("\n")[0]!));
  expect(stages).toHaveLength(2);
  for (const stage of stages) {
    expect(stage).toMatch(/^RUN chmod -R a\+rX /m);
    expect(stage.indexOf("chmod -R a+rX")).toBeLessThan(stage.indexOf("\nUSER node"));
  }
});

const stage = (name: string) =>
  read("Dockerfile").split(/^FROM /m).find((s) => s.split("\n")[0]!.endsWith(` AS ${name}`))!;

test("l'application web est construite dans son étape, puis seul le résultat entre dans le serveur", () => {
  expect(stage("web-build")).toContain("npm run build -w @soldes/web");
  const server = stage("server");
  expect(server).toContain("COPY --from=web-build /app/web/dist web/dist");
  expect(server).not.toContain("web/src");
  expect(server).not.toContain("server/public");
  expect(server).toContain("--omit=dev");
  expect(server).toMatch(/^USER node$/m);
  // Après la copie : les fichiers publics gardent les droits de la machine.
  expect(server.indexOf("chmod -R a+rX")).toBeGreaterThan(server.indexOf("--from=web-build"));
  expect(server).toMatch(/^RUN chmod -R a\+rX .*\/app\/web\b/m);
  expect(stage("test")).toMatch(/^RUN chmod -R a\+rX .*\/app\/web\b/m);
});

test("Docker reçoit les sources du web, jamais une construction ou des rapports de la machine", () => {
  const rules = read(".dockerignore").split("\n");
  expect(rules).toContain("!web");
  for (const excluded of ["web/dist", "**/test-results", "**/playwright-report"]) expect(rules).toContain(excluded);
  expect(read(".gitignore").split("\n")).toEqual(expect.arrayContaining(["test-results/", "playwright-report/"]));
});

test("les tests de la composition couvrent les deux ateliers", () => {
  expect(services()["tests"]).toContain("working_dir: /app");
  expect(services()["steam"]).not.toContain("working_dir");
  expect(stage("test")).toContain('CMD ["sh", "-c", "cd /app && npm test && npm run typecheck"]');
});

test("le guide répare aussi les droits des fichiers du web", () => {
  expect(read("docs/serveur.md")).toContain("chmod -R a+rX server web deploy package.json package-lock.json");
});

test("les tests du web démarrent sans écrire à côté de la configuration (utilisateur « node » dans l'image)", () => {
  const { scripts } = JSON.parse(read("web/package.json"));
  expect(scripts.test).toContain("--configLoader runner");
});

test("les essais de navigateur : à la demande, sans port, avec l'image de la version de Playwright installée", () => {
  const service = services()["e2e"]!;
  expect(service).toContain("profiles: [e2e]");
  expect(service).toContain("target: e2e");
  expect(service).toContain("init: true");
  expect(service).toContain("ipc: host");
  expect(service).not.toContain("ports:");
  const version = JSON.parse(read("web/package.json")).devDependencies["@playwright/test"];
  expect(read("Dockerfile")).toContain(`FROM mcr.microsoft.com/playwright:v${version}-noble AS e2e`);
  const e2e = stage("e2e") ?? read("Dockerfile").split(/^FROM /m).find((s) => s.includes(" AS e2e"))!;
  expect(e2e).toMatch(/^USER pwuser$/m);
  expect(e2e).toContain("server/src/content-policy.ts");
});

test("construire sans préciser de cible ne choisit pas l'image des essais de navigateur", () => {
  for (const name of ["server", "caddy", "db"]) expect(services()[name]).not.toContain("e2e");
});

test("chaque fichier du serveur importé par l'interface est copié dans les étapes qui la construisent", () => {
  const files = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name)) {
        for (const m of readFileSync(path, "utf8").matchAll(/["'](?:\.\.\/)+server\/(src\/[\w/.-]+\.ts)["']/g)) files.add(m[1]!);
      }
    }
  };
  walk(new URL("../../web/src", import.meta.url).pathname);
  expect(files.size).toBeGreaterThan(0);
  for (const name of ["web-build", "e2e"]) {
    const stage = read("Dockerfile").split(/^FROM /m).find((s) => s.split("\n")[0]!.endsWith(` AS ${name}`))!;
    for (const file of files) expect(stage, `${name} : ${file}`).toContain(`server/${file}`);
  }
});

test("le guide fait sauvegarder la base avant de passer aux catégories, et dit comment revenir", () => {
  const section = read("docs/serveur.md").split(/^## /m).find((s) => s.startsWith("Passer aux catégories")) ?? "";
  const backup = section.indexOf("(umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-avant-categories.sql)");
  const start = section.indexOf("docker compose up -d --build");
  expect(backup).toBeGreaterThan(-1);
  expect(backup).toBeLessThan(start);
  expect(section.indexOf('docker compose logs -t server | grep "collecte du compte"')).toBeLessThan(start);
  expect(section).toContain("git switch feat/categories-semaine");
  expect(section.slice(start)).toMatch(/git switch feat\/application-web\n +git pull --ff-only\n +docker compose up -d --build/);
});

test("le passage aux catégories dit d'abord de quelle version il part, car le retour y mène", () => {
  const section = read("docs/serveur.md").split(/^## /m).find((s) => s.startsWith("Passer aux catégories")) ?? "";
  const first = section.slice(0, section.indexOf("1. "));
  expect(first).toContain("git branch --show-current");
  expect(first).toContain("feat/application-web");
  expect(first).toContain("Passer de la page provisoire à l'application");
});

test("version : les trois paquets, le verrou et le journal des changements portent la même", () => {
  const version = JSON.parse(read("package.json")).version as string;
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  for (const name of ["server/package.json", "web/package.json"]) {
    expect(JSON.parse(read(name)).version, name).toBe(version);
  }
  const lock = JSON.parse(read("package-lock.json"));
  for (const key of ["", "server", "web"]) expect(lock.packages[key].version, key || "racine").toBe(version);
  const escaped = version.replaceAll(".", "\\.");
  expect(read("CHANGELOG.md")).toMatch(new RegExp(`^## (\\[?${escaped}\\b|Notes de la ${escaped}\\b)`, "m"));
});

test("la présentation renvoie au guide et dit que l'application est indépendante", () => {
  expect(read("README.md")).toContain("](docs/serveur.md)");
  expect(read("README.md")).toContain("non affiliée à Valve");
});

const version1 = () => read("docs/serveur.md").split(/^## /m).find((s) => s.startsWith("Passer à la version 1.0")) ?? "";

test("le guide fait noter le point de départ et sauvegarder avant de passer à la 1.0, et dit comment revenir", () => {
  const section = version1();
  const start = section.indexOf("docker compose up -d --build");
  const backup = section.indexOf("(umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-avant-1.0.sql)");
  expect(backup).toBeGreaterThan(-1);
  expect(backup).toBeLessThan(start);
  for (const noted of ["git branch --show-current", "git rev-parse --short HEAD"]) {
    expect(section.indexOf(noted), noted).toBeGreaterThan(-1);
    expect(section.indexOf(noted), noted).toBeLessThan(start);
  }
  expect(section).toMatch(/git switch main\n +git pull --ff-only/);
  expect(section.slice(start)).toMatch(/git switch --detach <[^>\n]+>\n +docker compose up -d --build/);
});

test("le guide permet d'essayer la 1.0 avant sa fusion dans main", () => {
  const section = version1();
  expect(section).toMatch(/git switch feat\/pour-vous-gouts\n +git pull --ff-only/);
});

test("le guide de la 1.0 explique la recréation de la base avant la commande, sans effacer les certificats", () => {
  const section = version1();
  expect(section).toMatch(/La base, elle, est recréée/);
  expect(section.indexOf("La base, elle, est recréée")).toBeLessThan(section.indexOf("docker volume rm"));
  expect(section).toMatch(/docker compose down\n +docker volume ls --filter name=pgdata\n +docker volume rm </);
  expect(section).not.toMatch(/docker compose down -v\n/);
});

test("l'image de test reçoit les documents que les tests lisent", () => {
  const rules = read(".dockerignore").split("\n");
  const copied = stage("test");
  for (const name of ["README.md", "CHANGELOG.md"]) {
    expect(rules, name).toContain(`!${name}`);
    expect(copied.match(/^COPY .*$/gm)!.join("\n"), name).toContain(name);
    expect(copied.match(/^RUN chmod -R a\+rX .*$/m)![0], name).toContain(`/app/${name}`);
  }
});

test("tant que la 1.0 n'est pas fusionnée, le guide le dit avant chaque commande qui mène à main", () => {
  const sections = read("docs/serveur.md").split(/^## /m).filter((s) => s.includes("git switch main"));
  expect(sections.length).toBeGreaterThanOrEqual(3);
  for (const section of sections) {
    const title = section.split("\n")[0]!;
    const warning = section.indexOf("`main` ne contient pas encore l'application");
    expect(warning, title).toBeGreaterThan(-1);
    expect(warning, title).toBeLessThan(section.indexOf("git switch main"));
  }
});

test("la présentation et le journal décrivent les alertes quotidiennes, sans l'ancienne mention d'absence", () => {
  for (const name of ["README.md", "CHANGELOG.md"]) {
    const text = read(name);
    expect(text, name).toContain("Alertes quotidiennes");
    expect(text, name).not.toContain("les envois automatiques ne sont pas encore là");
  }
});

test("tout document de docs/ nommé par un test, serveur ou web, entre dans l'image de test", () => {
  const named = new Set<string>();
  for (const folder of ["server/test", "web/test"]) {
    for (const file of readdirSync(new URL(`../../${folder}/`, import.meta.url), { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(file)) continue;
      // Les chemins lus depuis la racine du dépôt : « ../../docs/… » ou « docs/… » entre guillemets.
      for (const [, path] of read(`${folder}/${file}`).matchAll(/["'`](?:\.\.\/\.\.\/)?(docs\/[\w./-]+\.\w+)["'`]/g)) {
        named.add(path!);
      }
    }
  }
  expect([...named]).toEqual(expect.arrayContaining(["docs/serveur.md", "docs/superpowers/specs/2026-12-01-logo-prisme.svg"]));
  const rules = read(".dockerignore").split("\n");
  const copies = stage("test").match(/^COPY .*$/gm)!.join("\n");
  for (const path of named) {
    expect(rules, path).toContain(`!${path}`);
    expect(copies, path).toContain(path);
  }
});

test("l'instance de test privée : projet et image à part, aucun port public, pas de Caddy, mémoire plafonnée", () => {
  const file = read("compose.test.yaml");
  // Elle ne fait que compléter compose.yaml : aucun service nouveau.
  expect(Object.keys(YAML_SERVICES(file))).toEqual(["server", "db", "caddy"]);
  const all = YAML_SERVICES(file);
  expect(all["server"]).toContain("image: soldes-steam-serveur-test");
  expect(all["server"]).toContain('"127.0.0.1:3001:3000"');
  expect(file.match(/^\s+- "[^"]*:\d+:\d+(\/udp)?"/gm)).toEqual(['      - "127.0.0.1:3001:3000"']);
  expect(all["caddy"]).toContain("profiles:");
  expect(all["server"]).toContain("mem_limit:");
  expect(all["db"]).toContain("mem_limit:");
  expect(read("compose.yaml")).toContain("image: soldes-steam-serveur\n");
  // Données fictives : seulement dans le test, jamais dans la production.
  expect(all["server"]).toContain('DEMO_DATA: "1"');
  expect(read("compose.yaml")).not.toContain("DEMO_DATA");
  expect(read(".dockerignore").split("\n")).toContain("!compose.test.yaml");
  expect(stage("test")).toContain("compose.test.yaml");
});

test("le guide du test privé isole le dossier avant tout « docker compose » et dit comment revenir", () => {
  const section = read("docs/serveur.md").split(/^## /m).find((s) => s.startsWith("Instance de test privée")) ?? "";
  expect(section).not.toBe("");
  const isolate = section.indexOf("COMPOSE_PROJECT_NAME=soldes-test");
  expect(isolate).toBeGreaterThan(-1);
  expect(section).toContain("COMPOSE_FILE=compose.yaml:compose.test.yaml");
  expect(isolate).toBeLessThan(section.indexOf("docker compose build server"));
  expect(isolate).toBeLessThan(section.indexOf("section 3"));
  expect(section).toContain("tailscale serve --bg --https=443 http://127.0.0.1:3001");
  expect(section).toMatch(/### Revenir en arrière[\s\S]*tailscale serve --https=443 off[\s\S]*tailscale serve reset[\s\S]*tailscale down/);
  expect(section).not.toMatch(/docker compose down -v/);
});

/** Services d'un fichier de composition court (même découpage que services()). */
function YAML_SERVICES(file: string): Record<string, string> {
  const section = file.split(/^services:$/m)[1]!.split(/^(?=\S)/m)[0]!;
  const blocks = section.split(/^(?=  [a-z][\w-]*:$)/m).slice(1);
  return Object.fromEntries(blocks.map((b) => [b.trim().split(":")[0]!, b]));
}

test("le lien d'accès pointe vers la racine de ADMIN_HOST, sinon vers /admin du site", async () => {
  const { linkBase } = await import("../src/admin.ts");
  expect(linkBase({ ADMIN_HOST: "stats.exemple.fr", BASE_URL: "https://exemple.fr" })).toBe("https://stats.exemple.fr/");
  expect(linkBase({ BASE_URL: "https://exemple.fr/" })).toBe("https://exemple.fr/admin");
});
