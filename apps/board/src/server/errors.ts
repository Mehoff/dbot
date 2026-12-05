/** The user may not see or control this guild. Route handlers map it to 403. */
export class ForbiddenError extends Error {
  override readonly name = "ForbiddenError";
  constructor(message = "You can't control the bot in this server.") {
    super(message);
  }
}

/** The user's Discord authorization is gone (revoked, or the refresh failed): log in again. */
export class AuthExpiredError extends Error {
  override readonly name = "AuthExpiredError";
  constructor(message = "Your Discord login has expired. Log in again.", options?: ErrorOptions) {
    super(message, options);
  }
}
