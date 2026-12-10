FROM node:26.15.0-alpine3.24 AS node-base
RUN apk upgrade --no-cache zlib libssl3 libcrypto3 busybox busybox-binsh ssl_client
RUN npm install --global npm@12.2.3

FROM node-base AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && ./node_modules/.bin/esbuild ./src/server.ts --bundle --platform=node --format=esm \
    --packages=external --outfile=dist/services/server.mjs

FROM node-base AS production-dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM production-dependencies AS database-setup
COPY drizzle ./drizzle
COPY tools/setup-database.mjs ./tools/setup-database.mjs
USER node
CMD ["node", "tools/setup-database.mjs"]

FROM node-base AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist/services/server.mjs ./dist/services/server.mjs
RUN mkdir -p public/avatars && chown node:node public/avatars
USER node
CMD ["node", "dist/services/server.mjs"]
