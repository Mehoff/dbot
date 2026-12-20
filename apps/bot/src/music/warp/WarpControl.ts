import { z } from "zod";

const ReconnectSchema = z.object({ before: z.string(), after: z.string() });
/** Exit addresses as Cloudflare sees them. */
export type Reconnect = z.infer<typeof ReconnectSchema>;

/** Longer than the endpoint's own wait for the new connection. */
const TIMEOUT_MS = 40_000;

/** The `warp` container's control endpoint (`docker/warp/control.sh`). */
export class WarpControl {
  constructor(private readonly url: string) {}

  /** Cuts every open stream that goes through WARP. */
  async reconnect(): Promise<Reconnect> {
    const response = await fetch(new URL("/reconnect", this.url), {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`WARP control answered ${response.status}`);
    return ReconnectSchema.parse(await response.json());
  }
}
