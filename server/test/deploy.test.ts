import { readFileSync } from "node:fs";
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

test("caddy sert le domaine et relaie vers le serveur", () => {
  expect(read("deploy/Caddyfile")).toMatch(/^\{\$SITE_ADDRESS\} \{\n\treverse_proxy server:3000\n\}$/m);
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
  expect(lines.filter((l) => l.startsWith("(umask 077;"))).toHaveLength(2);
});

test("les images restent lisibles même si les fichiers de la machine ne le sont que par leur propriétaire", () => {
  const stages = read("Dockerfile").split(/^FROM /m).filter((s) => /^(\S+) AS (server|test)$/.test(s.split("\n")[0]!));
  expect(stages).toHaveLength(2);
  for (const stage of stages) {
    expect(stage).toMatch(/^RUN chmod -R a\+rX /m);
    expect(stage.indexOf("chmod -R a+rX")).toBeLessThan(stage.indexOf("\nUSER node"));
  }
});
