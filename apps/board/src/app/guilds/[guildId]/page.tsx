import { Skeleton } from "@mui/material";
import { Suspense } from "react";
import { GuildPlayerLoader } from "./GuildPlayerLoader";

export default function GuildPage({ params }: PageProps<"/guilds/[guildId]">) {
  return (
    <Suspense fallback={<Skeleton variant="rounded" height={420} />}>
      <GuildPlayerLoader params={params} />
    </Suspense>
  );
}
