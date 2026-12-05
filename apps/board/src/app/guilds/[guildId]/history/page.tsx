import { Skeleton } from "@mui/material";
import { Suspense } from "react";
import { GuildPlayerLoader } from "../GuildPlayerLoader";

/** F11: the player page opened on its History tab. */
export default function GuildHistoryPage({ params }: PageProps<"/guilds/[guildId]/history">) {
  return (
    <Suspense fallback={<Skeleton variant="rounded" height={420} />}>
      <GuildPlayerLoader params={params} initialTab="history" />
    </Suspense>
  );
}
