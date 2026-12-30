import { requireSession, withDiscordLogin } from "@/server/auth/session";
import { ForbiddenError } from "@/server/errors";
import { services } from "@/server/services";

/** For guild pages: null when the user may see this guild, otherwise the text to show instead. */
export async function guildAccessError(guildId: string): Promise<string | null> {
  const user = await requireSession();
  try {
    await withDiscordLogin(() => services().guildAccess.assertCanControl(user, guildId));
    return null;
  } catch (error) {
    if (error instanceof ForbiddenError) return error.message;
    throw error;
  }
}
