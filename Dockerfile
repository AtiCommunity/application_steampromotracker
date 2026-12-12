# Rien d'autre que Docker n'est à installer sur la machine.
# Cibles : « server » (l'application) et « test » (tests et essai Steam) ; « web-build » construit l'interface, « e2e » l'essaie dans les navigateurs.
FROM node:26-slim AS base
# HOME inscriptible quel que soit l'utilisateur choisi au lancement.
ENV HOME=/tmp NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/

# L'interface est construite à part : ses outils n'entrent pas dans l'image du serveur.
FROM base AS web-build
RUN npm ci
COPY web web
# Les types partagés de l'API.
COPY server/src/api.ts server/src/locales.ts server/src/
RUN npm run build -w @soldes/web

# Base de géolocalisation par IP (db-ip Lite), téléchargée à la construction ; son absence n'arrête rien.
FROM base AS geoip
COPY deploy/geoip.mjs /tmp/geoip.mjs
RUN node /tmp/geoip.mjs /geoip

FROM base AS server
ENV NODE_ENV=production GEOIP_DB=/app/geoip/dbip-country-lite.mmdb
RUN npm ci --omit=dev
COPY server/src server/src
COPY --from=web-build /app/web/dist web/dist
COPY --from=geoip /geoip /app/geoip
# Les droits de la machine sont copiés tels quels : « node » doit pouvoir tout lire.
RUN chmod -R a+rX /app/package.json /app/package-lock.json /app/server /app/web /app/geoip
WORKDIR /app/server
USER node
CMD ["node", "src/main.ts"]

# Essais dans les navigateurs, à la demande. L'image fournit Chromium, Firefox, WebKit et son Node.
FROM mcr.microsoft.com/playwright:v1.65.1-noble AS e2e
ENV HOME=/tmp NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY web web
COPY server/src/api.ts server/src/locales.ts server/src/content-policy.ts server/src/
# La construction et les rapports s'écrivent dans « web ».
RUN chmod -R a+rX /app/package.json /app/package-lock.json /app/server /app/web && chown -R pwuser /app/web
USER pwuser
CMD ["npm", "run", "e2e", "-w", "@soldes/web"]

FROM base AS test
RUN npm ci
# Cache de Vitest, inscriptible par tout utilisateur choisi au lancement.
RUN install -d -m 1777 node_modules/.vitest-cache
COPY server server
COPY web web
# Fichiers de déploiement, vérifiés par les tests.
COPY Dockerfile compose.yaml compose.test.yaml .env.example .gitignore .dockerignore ./
COPY deploy deploy
COPY docs/serveur.md docs/
# Le logo de référence : un test vérifie que l'icône lui est identique.
COPY docs/superpowers/specs/2026-12-01-logo-prisme.svg docs/superpowers/specs/
COPY README.md CHANGELOG.md ./
RUN chmod -R a+rX /app/package.json /app/package-lock.json /app/server /app/web /app/deploy /app/docs /app/README.md /app/CHANGELOG.md /app/Dockerfile /app/compose.yaml /app/compose.test.yaml /app/.env.example /app/.gitignore /app/.dockerignore
WORKDIR /app/server
USER node
CMD ["sh", "-c", "cd /app && npm test && npm run typecheck"]
