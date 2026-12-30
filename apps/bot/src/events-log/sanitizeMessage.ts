import { isIPv6 } from "node:net";

const MAX_LENGTH = 1_000;

/**
 * Error text every guild member may read: no URLs (googlevideo ones carry the server's address and a
 * signature), no IP addresses, one line, at most 1000 characters.
 */
export function sanitizeMessage(text: string): string {
  const clean = text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[url]")
    // The same URL without its scheme.
    .replace(/\S*videoplayback\S*/gi, "[url]")
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "[ip]")
    // Anything shaped like an IPv6 address: times ("12:34:56") look similar, so each one is checked.
    .replace(/[0-9a-f]*:[0-9a-f:]*:[0-9a-f:]*/gi, (match) => {
      const address = match.replace(/(?<!:):$/, "");
      return isIPv6(address) ? `[ip]${match.slice(address.length)}` : match;
    })
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();
  return clean.length > MAX_LENGTH ? `${clean.slice(0, MAX_LENGTH - 1)}…` : clean;
}
