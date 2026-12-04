import { Alert, Skeleton } from "@mui/material";
import { Suspense } from "react";
import { PlayerPage } from "@/features/player/PlayerPage";
import { requireSession, withDiscordLogin } from "@/server/auth/session";
import { ForbiddenError } from "@/server/errors";
import { services } from "@/server/services";

export default function GuildPage({ params }: PageProps<"/guilds/[guildId]">) {
  return (
    <Suspense fallback={<Skeleton variant="rounded" height={420} />}>
      <Guild params={params} />
    </Suspense>
  );
}

async function Guild({ params }: Pick<PageProps<"/guilds/[guildId]">, "params">) {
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
    />
  );
}
