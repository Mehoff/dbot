/** `fetch` through an HTTP proxy (Bun's `proxy` option), or the plain one without a proxy. */
export function proxyFetch(proxyUrl: string | undefined): typeof fetch {
  if (!proxyUrl) return fetch;
  const proxied = (input: string | URL | Request, init?: RequestInit) =>
    fetch(input, { ...init, proxy: proxyUrl });
  return Object.assign(proxied, { preconnect: fetch.preconnect });
}
