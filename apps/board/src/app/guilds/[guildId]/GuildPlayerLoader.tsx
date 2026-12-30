import { Alert } from "@mui/material";
import { PlayerPage } from "@/features/player/PlayerPage";
import { services } from "@/server/services";
import { guildAccessError } from "./guildAccess";

/** Shared by `/guilds/[guildId]` and its `/history`: access check + initial state. */
export async function GuildPlayerLoader({
  params,
  initialTab,
}: {
  params: Promise<{ guildId: string }>;
  initialTab?: "history";
}) {
  const { guildId } = await params;
  const denied = await guildAccessError(guildId);
  if (denied) return <Alert severity="error">{denied}</Alert>;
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
