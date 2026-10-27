/** A time-ordered uuid v7. The Bun-only call lives here, like the other Bun adapters. */
export function newId(): string {
  return Bun.randomUUIDv7();
}
