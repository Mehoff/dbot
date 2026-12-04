import { LinearProgress } from "@mui/material";
import { Suspense } from "react";
import { GuildsShell } from "@/features/guilds/GuildsShell";
import { loadOverview } from "@/server/guilds/overview";

export default function GuildsLayout({ children }: LayoutProps<"/guilds">) {
  return (
    <Suspense fallback={<LinearProgress />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const { user, overview } = await loadOverview();
  return (
    <GuildsShell user={{ name: user.name, image: user.image }} initial={overview}>
      {children}
    </GuildsShell>
  );
}
