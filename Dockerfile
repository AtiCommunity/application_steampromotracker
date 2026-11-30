# Image de l'essai Steam : rien d'autre que Docker n'est à installer sur la machine.
FROM node:26-slim
# HOME inscriptible quel que soit l'utilisateur choisi au lancement.
ENV HOME=/tmp NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
RUN npm ci
# Cache de Vitest, inscriptible par tout utilisateur choisi au lancement.
RUN install -d -m 1777 node_modules/.vitest-cache
COPY server server
WORKDIR /app/server
USER node
CMD ["sh", "-c", "npm test && npm run typecheck"]
