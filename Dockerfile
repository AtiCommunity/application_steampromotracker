# Rien d'autre que Docker n'est à installer sur la machine.
# Deux cibles : « server » (l'application) et « test » (tests et essai Steam).
FROM node:26-slim AS base
# HOME inscriptible quel que soit l'utilisateur choisi au lancement.
ENV HOME=/tmp NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/

FROM base AS server
ENV NODE_ENV=production
RUN npm ci --omit=dev
COPY server/src server/src
COPY server/public server/public
# Les droits de la machine sont copiés tels quels : « node » doit pouvoir tout lire.
RUN chmod -R a+rX /app/package.json /app/package-lock.json /app/server
WORKDIR /app/server
USER node
CMD ["node", "src/main.ts"]

FROM base AS test
RUN npm ci
# Cache de Vitest, inscriptible par tout utilisateur choisi au lancement.
RUN install -d -m 1777 node_modules/.vitest-cache
COPY server server
# Fichiers de déploiement, vérifiés par les tests.
COPY Dockerfile compose.yaml .env.example .gitignore .dockerignore ./
COPY deploy deploy
COPY docs/serveur.md docs/
RUN chmod -R a+rX /app/package.json /app/package-lock.json /app/server /app/deploy /app/docs /app/Dockerfile /app/compose.yaml /app/.env.example /app/.gitignore /app/.dockerignore
WORKDIR /app/server
USER node
CMD ["sh", "-c", "npm test && npm run typecheck"]
