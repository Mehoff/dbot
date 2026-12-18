# Build from the workspace root: docker build -f apps/board/Dockerfile .
FROM oven/bun:1.4.3-slim AS bun

# Next builds and runs on Node; Bun only installs and runs the script.
FROM node:24-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# The font download in `next build` needs CA certificates, which the slim image lacks.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/bot/package.json apps/bot/
COPY apps/board/package.json apps/board/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY packages packages
COPY apps/board apps/board
RUN cd apps/board && bun run build

FROM node:24-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/board/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/board/.next/static apps/board/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=3s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/board/server.js"]
