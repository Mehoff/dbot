import { SnowflakeSchema } from "@hovorylka/shared";
import { getSessionUser } from "@/server/auth/session";
import { AuthExpiredError, ForbiddenError } from "@/server/errors";
import { playerEventStream } from "@/server/player/playerEventStream";
import { services } from "@/server/services";

/**
 * F10's live stream for one guild (SSE). Reading the request makes it dynamic (with Cache
 * Components there's no `dynamic = "force-dynamic"`), and the response streams as it's written.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/guilds/[guildId]/events">,
) {
  const user = await getSessionUser();
  if (!user) return new Response("Log in again.", { status: 401 });
  const guildId = SnowflakeSchema.safeParse((await params).guildId);
  if (!guildId.success) return new Response("Not a guild id.", { status: 400 });
  try {
    await services().guildAccess.assertCanControl(user, guildId.data);
  } catch (error) {
    if (error instanceof ForbiddenError) return new Response(error.message, { status: 403 });
    if (error instanceof AuthExpiredError) return new Response(error.message, { status: 401 });
    throw error;
  }

  const stream = playerEventStream(services().bridge, guildId.data, request.signal);
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      // Tells nginx-style proxies not to buffer (Caddy streams text/event-stream as is).
      "x-accel-buffering": "no",
    },
  });
}
