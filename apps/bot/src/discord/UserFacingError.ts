/**
 * An error whose message is safe to show to the Discord user as-is (ephemeral).
 * Anything else that escapes a handler is logged and replaced with a generic message.
 */
export class UserFacingError extends Error {
  override readonly name = "UserFacingError";
}
