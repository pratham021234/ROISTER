import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { CampaignsWorkspace } from "@/features/campaigns/components/campaigns-workspace";
import { listCampaignRecords } from "@/features/campaigns/server/campaign-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";

export const metadata: Metadata = {
  title: "Campaigns",
  description: "Manage outbound lead qualification campaigns and ICP pipelines.",
};

async function CampaignsWorkspaceLoader() {
  await connection();
  const [dbStatus, { workspaceScope }] = await Promise.all([
    checkDatabaseConnection(),
    requireWorkspaceContext(),
  ]);

  const campaigns = dbStatus.connected ? await listCampaignRecords(workspaceScope) : [];

  return (
    <CampaignsWorkspace
      initialCampaigns={campaigns}
      databaseConfigured={dbStatus.configured}
      databaseConnected={dbStatus.connected}
    />
  );
}

export default function CampaignsPage() {
  return (
    <Suspense
      fallback={<CampaignsWorkspace databaseConfigured={false} databaseConnected={false} />}
    >
      <CampaignsWorkspaceLoader />
    </Suspense>
  );
}
