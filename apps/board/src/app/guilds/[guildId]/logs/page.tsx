import { Alert, Skeleton, Stack } from "@mui/material";
import { Suspense } from "react";
import { PageHeading } from "@/features/guilds/PageHeading";
import { LogList } from "@/features/logs/LogList";
import { services } from "@/server/services";
import { guildAccessError } from "../guildAccess";

/** F18: what went wrong with the bot in this server. */
export default function GuildLogsPage({ params }: PageProps<"/guilds/[guildId]/logs">) {
  return (
    <Suspense fallback={<Skeleton variant="rounded" height={420} />}>
      <Logs params={params} />
    </Suspense>
  );
}

async function Logs({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const denied = await guildAccessError(guildId);
  if (denied) return <Alert severity="error">{denied}</Alert>;
  const meta = await services().bridge.getGuildMeta(guildId);
  return (
    <Stack spacing={3}>
      <PageHeading
        title={meta ? `Logs · ${meta.name}` : "Logs"}
        backHref={`/guilds/${guildId}`}
        backLabel="Back to the player"
      />
      <LogList guildId={guildId} />
    </Stack>
  );
}
