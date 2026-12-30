import { SnowflakeSchema } from "@hovorylka/shared";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { waitForGuild } from "@/server/guilds/waitForGuild";
import { services } from "@/server/services";

/**
 * Where Discord returns to from the bot invite: `?guild_id=…` when the bot was added, `?error=…` when
 * the user cancelled. The `code` it also sends is ignored: the bot joins without exchanging it.
 */
export async function GET(request: Request) {
  const guildId = SnowflakeSchema.safeParse(new URL(request.url).searchParams.get("guild_id"));
  if (guildId.success && (await getSessionUser())) {
    await waitForGuild(services().bridge, guildId.data);
  }
  redirect("/guilds");
}
