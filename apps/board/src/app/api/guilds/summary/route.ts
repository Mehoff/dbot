import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { AuthExpiredError } from "@/server/errors";
import { services } from "@/server/services";

/** The overview DTO for the cards' 10s polling. `?refresh=1` refetches the user's Discord guilds. */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    return NextResponse.json(await services().overview.load(user, { refresh }), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthExpiredError) {
      return NextResponse.json({ error: "reauth" }, { status: 401 });
    }
    throw error;
  }
}
