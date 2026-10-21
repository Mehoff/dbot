/**
 * Component customIds have the stable format `<prefix>:<action>[:<arg>]` (≤ 100 chars).
 * Prefix and action can't contain ":", the arg can (it is everything after the second ":").
 */
export interface ParsedCustomId {
  prefix: string;
  action: string;
  arg?: string;
}

export const CUSTOM_ID_MAX_LENGTH = 100;
const SEGMENT = /^[a-z0-9_-]+$/i;

/** A valid prefix or action: letters, digits, "_" and "-". */
export function isValidSegment(segment: string): boolean {
  return SEGMENT.test(segment);
}

export function buildCustomId(prefix: string, action: string, arg?: string): string {
  if (!SEGMENT.test(prefix) || !SEGMENT.test(action)) {
    throw new Error(`Invalid customId segments: "${prefix}", "${action}"`);
  }
  const id = arg === undefined ? `${prefix}:${action}` : `${prefix}:${action}:${arg}`;
  if (id.length > CUSTOM_ID_MAX_LENGTH) {
    throw new Error(`customId is longer than ${CUSTOM_ID_MAX_LENGTH} chars: ${id}`);
  }
  return id;
}

export function parseCustomId(customId: string): ParsedCustomId | null {
  const first = customId.indexOf(":");
  if (first === -1) return null;
  const second = customId.indexOf(":", first + 1);

  const prefix = customId.slice(0, first);
  const action = second === -1 ? customId.slice(first + 1) : customId.slice(first + 1, second);
  if (!SEGMENT.test(prefix) || !SEGMENT.test(action)) return null;

  return second === -1 ? { prefix, action } : { prefix, action, arg: customId.slice(second + 1) };
}
