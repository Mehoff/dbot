import "server-only";
import { schema } from "@hovorylka/db";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../db.ts";
import type { DiscordTokens } from "../discord/DiscordUserGuildsService.ts";
import { AuthExpiredError } from "../errors.ts";
import type { SessionUser } from "../GuildAccessService.ts";
import { auth } from "./auth.ts";

/** Where a missing or expired login goes. */
export const LOGIN_PATH = "/";

/** The session's user, or null, for route handlers and server actions. Extends the session when it's due. */
export function getSessionUser(): Promise<SessionUser | null> {
  return readSessionUser({ disableRefresh: false });
}

/**
 * The same for pages and layouts: call it inside a Suspense boundary. It never extends the session:
 * a render can't set cookies, so only the database expiry would move and the browser's cookie would
 * still die on the old date. The overview polling (a route handler) extends both.
 */
export function getPageUser(): Promise<SessionUser | null> {
  return readSessionUser({ disableRefresh: true });
}

async function readSessionUser(query: { disableRefresh: boolean }): Promise<SessionUser | null> {
  // headers() first: during prerender it marks the render dynamic before auth() needs the env.
  const requestHeaders = await headers();
  const session = await auth().api.getSession({ headers: requestHeaders, query });
  if (!session) return null;
  const { id, name, image, discordId } = session.user;
  if (!discordId) return null;
  return { id, name, image: image ?? null, discordId };
}

/** The real check behind every page (the proxy's cookie check is only a hint). */
export async function requireSession(): Promise<SessionUser> {
  const user = await getPageUser();
  if (!user) redirect(LOGIN_PATH);
  return user;
}

/** Runs `load`, and sends the user back to log in when Discord no longer accepts their token. */
export async function withDiscordLogin<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AuthExpiredError) redirect(`${LOGIN_PATH}?reauth=1`);
    throw error;
  }
}

/** Discord tokens from Better Auth's `account` row, refreshed by Better Auth when expired. */
export const discordTokens: DiscordTokens = {
  async getAccessToken(userId) {
    const [account] = await db()
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "discord")))
      .limit(1);
    if (!account) throw new AuthExpiredError();
    try {
      const { accessToken } = await auth().api.getAccessToken({
        body: { accountId: account.id, userId },
      });
      if (!accessToken) throw new AuthExpiredError();
      return accessToken;
    } catch (error) {
      // A revoked grant or a failed refresh: only a new login fixes it.
      throw error instanceof AuthExpiredError
        ? error
        : new AuthExpiredError(undefined, { cause: error });
    }
  },
};
