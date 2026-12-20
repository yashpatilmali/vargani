# syntax=docker/dockerfile:1
# One Dockerfile, three targets: api (also used for the worker), web and admin.
# Used by `docker compose --profile apps up --build`. Production images are refined in Phase 7
# (smaller runtime image, Chromium for PDFs, non-root user).

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
# Do not download the test MongoDB binary during image builds.
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @vargani/api build \
  && pnpm --filter @vargani/web exec vite build \
  && pnpm --filter @vargani/admin exec vite build

FROM base AS api
COPY --from=build /repo /repo
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]

FROM nginx:1.29-alpine AS web
COPY docker/nginx/web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html

FROM nginx:1.29-alpine AS admin
COPY docker/nginx/admin.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/admin/dist /usr/share/nginx/html
