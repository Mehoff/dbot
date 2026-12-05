import { Alert } from "@mui/material";
import { PlayerPage } from "@/features/player/PlayerPage";
import { requireSession, withDiscordLogin } from "@/server/auth/session";
import { ForbiddenError } from "@/server/errors";
import { services } from "@/server/services";

/** Shared by `/guilds/[guildId]` and `/guilds/[guildId]/history`: access check + initial state. */
export async function GuildPlayerLoader({
  params,
  initialTab,
}: {
  params: Promise<{ guildId: string }>;
  initialTab?: "history";
}) {
  const { guildId } = await params;
  const user = await requireSession();
  try {
    await withDiscordLogin(() => services().guildAccess.assertCanControl(user, guildId));
  } catch (error) {
    if (error instanceof ForbiddenError) return <Alert severity="error">{error.message}</Alert>;
    throw error;
  }
  const { bridge } = services();
  const [snapshot, meta, botOnline] = await Promise.all([
    bridge.getSnapshot(guildId),
    bridge.getGuildMeta(guildId),
    bridge.isBotOnline(),
  ]);
  return (
    <PlayerPage
      guildId={guildId}
      // The SSE hello replaces this within a moment and sets the real clock offset.
      initial={{ snapshot, meta, botOnline, clockOffsetMs: 0 }}
      {...(initialTab ? { initialTab } : {})}
    />
  );
}
