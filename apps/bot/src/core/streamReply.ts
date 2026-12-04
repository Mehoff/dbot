import { z } from "zod";

export interface StreamEntry {
  id: string;
  /** null when the entry was trimmed from the stream while still pending. */
  fields: Record<string, string> | null;
}

const EntrySchema = z.tuple([z.string(), z.array(z.string()).nullable()]);
const EntriesSchema = z.array(EntrySchema);
/** RESP3 (what Bun speaks) returns `{ [stream]: entries }`, RESP2 `[[stream, entries], ...]`. */
const ReplySchema = z.union([
  z.null(),
  z.record(z.string(), EntriesSchema),
  z.array(z.tuple([z.string(), EntriesSchema])),
]);

/** Flattens an XREADGROUP reply for one or more streams. Throws if the shape is unknown. */
export function parseStreamReply(reply: unknown): StreamEntry[] {
  const parsed = ReplySchema.parse(reply);
  if (parsed === null) return [];
  const perStream = Array.isArray(parsed)
    ? parsed.map(([, entries]) => entries)
    : Object.values(parsed);
  return perStream.flat().map(([id, flat]) => ({ id, fields: flat && toRecord(flat) }));
}

function toRecord(flat: string[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (let i = 0; i + 1 < flat.length; i += 2) {
    // Both reads are in bounds (loop condition), noUncheckedIndexedAccess just can't tell.
    fields[flat[i] as string] = flat[i + 1] as string;
  }
  return fields;
}
