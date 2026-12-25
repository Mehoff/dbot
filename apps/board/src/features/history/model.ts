import { HISTORY_END_REASONS, HISTORY_VIA } from "@hovorylka/db";
import { z } from "zod";

export const HistoryEntrySchema = z.object({
  id: z.string(),
  track: z.object({
    source: z.literal("youtube"),
    sourceId: z.string(),
    title: z.string(),
    artists: z.array(z.string()),
    album: z.string().nullable(),
    durationMs: z.number().nullable(),
    artworkUrl: z.string().nullable(),
  }),
  requestedBy: z.object({ id: z.string(), name: z.string(), avatarUrl: z.string().nullable() }),
  via: z.enum(HISTORY_VIA),
  /** Back-to-back plays merged into this entry (F19: loop=track). */
  playCount: z.number().int().positive(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  /** null while it's still playing. */
  endReason: z.enum(HISTORY_END_REASONS).nullable(),
});
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

export interface HistoryPage {
  entries: HistoryEntry[];
  /** Pass back for the next (older) page; null at the end. */
  nextCursor: string | null;
}

/** Keyset position: the last row's `(started_at, id)`. Opaque to the client. */
const CursorSchema = z.object({ t: z.number().int().nonnegative(), id: z.uuid() });
export type HistoryCursor = { startedAt: number; id: string };

export function encodeCursor({ startedAt, id }: HistoryCursor): string {
  return Buffer.from(JSON.stringify({ t: startedAt, id })).toString("base64url");
}

/** null for anything that isn't a cursor we made (a bad one restarts from the newest). */
export function decodeCursor(raw: string): HistoryCursor | null {
  try {
    const parsed = CursorSchema.safeParse(JSON.parse(Buffer.from(raw, "base64url").toString()));
    return parsed.success ? { startedAt: parsed.data.t, id: parsed.data.id } : null;
  } catch {
    return null;
  }
}
