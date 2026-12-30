import { Skeleton } from "@mui/material";
import { Suspense } from "react";
import { AddServerView } from "@/features/guilds/AddServerView";
import { loadOverview } from "@/server/guilds/overview";

export default function AddServerPage() {
  return (
    <Suspense fallback={<Skeleton variant="rounded" height={320} />}>
      <AddServer />
    </Suspense>
  );
}

async function AddServer() {
  const { overview } = await loadOverview();
  return <AddServerView initial={overview} />;
}
