import { Alert, Typography } from "@mui/material";
import { Suspense } from "react";
import { requireSession, withDiscordLogin } from "@/server/auth/session";
import { ForbiddenError } from "@/server/errors";
import { services } from "@/server/services";

/** Placeholder until F10's live player. Already enforces the access rule. */
export default function GuildPage({ params }: PageProps<"/guilds/[guildId]">) {
  return (
    <Suspense>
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
  return <Typography color="text.secondary">The player for this server arrives in F10.</Typography>;
}
