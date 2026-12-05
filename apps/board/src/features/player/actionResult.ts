/** What every player server action returns (serializable; errors carry the shared messages). */
export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };
