# syntax=docker/dockerfile:1
# Multi-target build: `platform-api` and `alibi-api` (NestJS), and `web`
# (nginx serving platform-web at / and the alibi-web remote at /games/alibi/).

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@10.18.3 --activate
WORKDIR /app

FROM base AS build
# Install with only manifests first for better layer caching.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc turbo.json tsconfig.base.json ./
COPY apps/e2e/package.json apps/e2e/
COPY apps/platform-api/package.json apps/platform-api/
COPY apps/platform-web/package.json apps/platform-web/
COPY games/alibi/api/package.json games/alibi/api/
COPY games/alibi/web/package.json games/alibi/web/
COPY games/alibi/e2e/package.json games/alibi/e2e/
COPY games/alibi/game/package.json games/alibi/game/
COPY games/alibi/contracts/package.json games/alibi/contracts/
COPY packages/ui/package.json packages/ui/
COPY packages/game-sdk/package.json packages/game-sdk/
COPY packages/game-dev-host/package.json packages/game-dev-host/
COPY packages/platform-contracts/package.json packages/platform-contracts/
RUN pnpm install --frozen-lockfile
COPY . .
# Optional short commit hash shown next to the build date (`.git` is not in the context).
ARG GIT_SHA=
ENV GIT_SHA=$GIT_SHA
RUN pnpm turbo run build \
  --filter=@party-games/platform-api --filter=@party-games/platform-web \
  --filter=@mystery-game/api --filter=@mystery-game/web

FROM base AS platform-api
ENV NODE_ENV=production PORT=3001
COPY --from=build /app /app
WORKDIR /app/apps/platform-api
EXPOSE 3001
CMD ["node", "dist/main.js"]

FROM base AS alibi-api
ENV NODE_ENV=production PORT=3000
COPY --from=build /app /app
WORKDIR /app/games/alibi/api
EXPOSE 3000
CMD ["node", "dist/main.js"]

FROM nginx:1.27-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/platform-web/dist /usr/share/nginx/html
COPY --from=build /app/games/alibi/web/dist /usr/share/nginx/html/games/alibi
EXPOSE 80
