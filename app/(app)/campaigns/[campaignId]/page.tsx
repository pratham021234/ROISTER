import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SkeletonCard } from "@/components/ui";
import { CampaignDetailWorkspace } from "@/features/campaigns/components/campaign-detail-workspace";
import {
  CampaignNotFoundError,
  getCampaignDetailRecord,
} from "@/features/campaigns/server/campaign-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { APP_CONFIG } from "@/lib/config";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness } from "@/lib/env";

export const metadata: Metadata = {
  title: "Campaign Workspace",
  description: "Upload CSV lead lists, inspect preprocessing, and extract ICP criteria.",
};

async function CampaignDetailLoader({ params }: { params: Promise<{ campaignId: string }> }) {
  await connection();
  const [{ campaignId }, dbStatus, readiness, { workspaceScope }] = await Promise.all([
    params,
    checkDatabaseConnection(),
    Promise.resolve(getEnvironmentReadiness()),
    requireWorkspaceContext(),
  ]);

  if (!dbStatus.connected) {
    notFound();
  }

  let campaign;
  try {
    campaign = await getCampaignDetailRecord(campaignId, workspaceScope);
  } catch (err) {
    if (err instanceof CampaignNotFoundError) {
      notFound();
    }
    throw err;
  }

  return (
    <CampaignDetailWorkspace
      initialCampaign={campaign}
      storageConfigured={readiness.storageConfigured}
      storageReason={readiness.storageReason}
      maxCsvUploadMb={APP_CONFIG.processingDefaults.maxCsvUploadMb}
      maxIcpPdfMb={APP_CONFIG.processingDefaults.maxIcpPdfMb}
    />
  );
}

export default function CampaignDetailPage({ params }: PageProps<"/campaigns/[campaignId]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <SkeletonCard />
          <div className="grid gap-6 lg:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      }
    >
      <CampaignDetailLoader params={params} />
    </Suspense>
  );
}
