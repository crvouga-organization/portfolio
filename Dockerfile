# syntax=docker/dockerfile:1
#
# Build from the repo root: docker build -t portfolio-app .
# Debian, not Alpine: the build renders the resume PDF with Playwright's
# Chromium (src/resume.ts), which ships glibc-only.
FROM node:22-bookworm-slim AS dependencies

# bun binary for `bun install --frozen-lockfile`; astro build runs via node.
COPY --from=oven/bun:1.4.4 /usr/local/bin/bun /usr/local/bin/bun

WORKDIR /app
ARG TARGETARCH

COPY package.json bun.lock ./
COPY tsconfig.json ./

RUN --mount=type=cache,id=bun-1.4.4-${TARGETARCH},target=/root/.bun/install/cache bun install --frozen-lockfile

# Matches the lockfile's Playwright version, and is cached with it: this layer
# only rebuilds when dependencies change, not when content does.
RUN node node_modules/playwright/cli.js install --with-deps --only-shell chromium

FROM dependencies AS build

WORKDIR /app

COPY . .

RUN bun run build

# Pre-compress text assets for nginx's gzip_static. No .br: nginx:alpine has no
# Brotli module to serve them. The build also wrote the hashed CSP snippet to
# .astro/csp-header.conf (see scripts/csp.ts); fail here if it is missing.
RUN test -s .astro/csp-header.conf \
  && find dist -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' \
    -o -name '*.svg' -o -name '*.txt' -o -name '*.xml' -o -name '*.json' \
    -o -name '*.webmanifest' \) -exec gzip -9 -k -n {} +

FROM nginx:alpine

LABEL org.opencontainers.image.source=https://github.com/crvouga-organization/portfolio
LABEL org.opencontainers.image.description="chrisvouga.dev portfolio static site"

# Replace the stock virtual host in place. A runtime that restores deleted
# base-layer files would otherwise serve the stock site for production hosts.
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Snippets live outside conf.d, which nginx.conf includes at http level.
COPY nginx/security-headers.conf /etc/nginx/snippets/
COPY --from=build /app/.astro/csp-header.conf /etc/nginx/snippets/

COPY --from=build /app/dist /usr/share/nginx/html

# Fail the image build, not the container start, on a bad config.
RUN nginx -t

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
