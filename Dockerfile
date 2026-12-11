# syntax=docker/dockerfile:1
FROM node:24.22.2-bookworm-slim AS verification
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY server/ ./server/
COPY tests/ ./tests/
COPY tools/ ./tools/
COPY dist/ ./dist/
COPY docker/ ./docker/
COPY compose.yaml compose.internet.yaml compose.proxy.yaml ./
COPY README.md INSTALLAZIONE.md .env.example .env.internet.example .env.proxy.example ./
COPY docs/ ./docs/
RUN --network=none npm run check && npm test

FROM node:24.22.2-bookworm-slim

ENV NODE_ENV=production \
    CENTRALINO_DOCKER=1 \
    TZ=Europe/Rome \
    CENTRALINO_DATA_DIR=/var/lib/centralino \
    CENTRALINO_ORIGIN=http://127.0.0.1:8080 \
    BIND_ADDRESS=127.0.0.1 \
    PORT=8080

RUN groupadd --gid 10001 centralino \
    && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin centralino \
    && mkdir -p /var/lib/centralino \
    && chown 10001:10001 /var/lib/centralino

WORKDIR /app
COPY package.json ./
COPY server/ ./server/
COPY dist/ ./dist/
COPY docker/web-health.mjs ./docker/web-health.mjs

USER 10001:10001
CMD ["node", "server/server.mjs"]
