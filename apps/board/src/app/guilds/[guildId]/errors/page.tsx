import { Skeleton } from "@mui/material";
import { Suspense } from "react";
import { GuildPlayerLoader } from "../GuildPlayerLoader";

/** F18: the player page opened on its Errors tab. */
export default function GuildErrorsPage({ params }: PageProps<"/guilds/[guildId]/errors">) {
  return (
    <Suspense fallback={<Skeleton variant="rounded" height={420} />}>
      <GuildPlayerLoader params={params} initialTab="errors" />
    </Suspense>
  );
}
