import type { Result } from "../core/Result.ts";
import type { PlayerError } from "../player/playerError.ts";

/**
 * An error whose message is safe to show to the Discord user as-is (ephemeral).
 * Anything else that escapes a handler is logged and replaced with a generic message.
 */
export class UserFacingError extends Error {
  override readonly name = "UserFacingError";
}

/** A PlayerController result's value, or its error (from the shared messages map) shown to the user. */
export function unwrap<T>(result: Result<T, PlayerError>): T {
  if (!result.ok) throw new UserFacingError(result.error.message);
  return result.value;
}
