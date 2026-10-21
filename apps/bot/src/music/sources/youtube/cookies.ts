/**
 * Netscape cookies.txt (what yt-dlp takes via --cookies, and what browser export extensions
 * produce) → a `Cookie:` header value for youtubei.js. Only youtube.com cookies are kept.
 */
export function cookieHeaderFromNetscape(contents: string): string {
  const pairs: string[] = [];
  for (const rawLine of contents.split(/\r?\n/)) {
    // "#HttpOnly_" prefixed lines are real cookies; other "#" lines are comments.
    const line = rawLine.startsWith("#HttpOnly_") ? rawLine.slice("#HttpOnly_".length) : rawLine;
    if (!line.trim() || line.startsWith("#")) continue;
    const fields = line.split("\t");
    if (fields.length < 7) continue;
    const [domain, , , , , name, value] = fields;
    if (!domain || !name || !/(^|\.)youtube\.com$/i.test(domain)) continue;
    pairs.push(`${name}=${value ?? ""}`);
  }
  return pairs.join("; ");
}
