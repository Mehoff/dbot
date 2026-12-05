import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Optimistic only: no session cookie → back to the landing page. A cookie can be stale or forged,
 * so every page, action and route still calls `requireSession()` itself.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL("/", request.url));
  return NextResponse.next();
}

export const config = { matcher: ["/guilds/:path*"] };
