import { Suspense } from "react";
import { GuildOverviewView } from "@/features/guilds/GuildOverviewView";
import { loadOverview } from "@/server/guilds/overview";
import GuildsLoading from "./loading";

export default function GuildsPage() {
  return (
    <Suspense fallback={<GuildsLoading />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const { overview } = await loadOverview();
  return <GuildOverviewView initial={overview} />;
}
