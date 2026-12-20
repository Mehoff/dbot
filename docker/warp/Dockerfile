# Cloudflare WARP in proxy mode (no extra container privileges needed). HTTP proxy on :1080, control endpoint on :1081.
# Build from the workspace root: docker build -f docker/warp/Dockerfile .
FROM ubuntu:24.04
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl dbus gnupg socat \
  && curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg | gpg --dearmor -o /usr/share/keyrings/warp.gpg \
  && echo "deb [signed-by=/usr/share/keyrings/warp.gpg] https://pkg.cloudflareclient.com/ noble main" > /etc/apt/sources.list.d/warp.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends cloudflare-warp \
  && rm -rf /var/lib/apt/lists/*
COPY docker/warp/start.sh docker/warp/control.sh /
EXPOSE 1080 1081
HEALTHCHECK --interval=60s --timeout=15s --start-period=60s --start-interval=3s CMD curl -fsS -m 10 -x http://127.0.0.1:1080 https://www.cloudflare.com/cdn-cgi/trace | grep -q '^warp=on'
CMD ["/start.sh"]
