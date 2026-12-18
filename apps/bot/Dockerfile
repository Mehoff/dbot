# Build from the workspace root: docker build -f apps/bot/Dockerfile .
FROM denoland/deno:bin-2.9.9 AS deno

FROM oven/bun:1.4.3-slim AS deps
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/bot/package.json apps/bot/
COPY apps/board/package.json apps/board/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --production --filter hovorylka-bot

FROM oven/bun:1.4.3-slim
ARG TARGETARCH
ARG YTDLP_VERSION=2026.12.12
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg \
  && rm -rf /var/lib/apt/lists/*
# In its own directory, owned by the runtime user, because `yt-dlp -U` replaces the file.
RUN set -eu; \
  case "$TARGETARCH" in arm64) asset=yt-dlp_linux_aarch64 ;; *) asset=yt-dlp_linux ;; esac; \
  base="https://github.com/yt-dlp/yt-dlp/releases/download/$YTDLP_VERSION"; \
  mkdir /opt/yt-dlp; cd /opt/yt-dlp; \
  curl -fsSLO "$base/$asset"; \
  curl -fsSL "$base/SHA2-256SUMS" | grep " $asset\$" | sha256sum -c -; \
  mv "$asset" yt-dlp; chmod +x yt-dlp; chown -R bun:bun /opt/yt-dlp
COPY --from=deno /deno /usr/local/bin/deno
ENV PATH="/opt/yt-dlp:$PATH" NODE_ENV=production
WORKDIR /app
COPY --from=deps /app ./
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/bot apps/bot
WORKDIR /app/apps/bot
USER bun
HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --start-interval=3s CMD ["bun", "scripts/healthcheck.ts"]
CMD ["./docker/start.sh"]
