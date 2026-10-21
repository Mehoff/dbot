/**
 * Redis key builders. Every Redis key in the workspace is built here, never as a literal
 * at the call site. F06 adds the player/bridge keys.
 */
const PREFIX = "hovorylka";

export const keys = {
  /** Cached search results for one (source, query, limit). `hash` is computed by the caller. */
  searchCache: (hash: string) => `${PREFIX}:search:${hash}`,
} as const;
