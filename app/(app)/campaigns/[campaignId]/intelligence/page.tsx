import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SkeletonCard } from "@/components/ui";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";
import { IcpIntelligenceWorkspace } from "@/features/intelligence/components/icp-intelligence-workspace";
import { getCampaignIntelligence } from "@/features/intelligence/server/intelligence-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness } from "@/lib/env";

export const metadata: Metadata = {
  title: "ICP Intelligence",
  description: "Review, edit, and approve structured ICP intelligence extracted from your PDF.",
};

async function IntelligenceLoader({ params }: { params: Promise<{ campaignId: string }> }) {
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

  let state;
  try {
    state = await getCampaignIntelligence(campaignId, workspaceScope);
  } catch (err) {
    if (err instanceof CampaignNotFoundError) {
      notFound();
    }
    throw err;
  }

  return (
    <IcpIntelligenceWorkspace initialState={state} geminiConfigured={readiness.geminiConfigured} />
  );
}

export default function CampaignIntelligencePage({
  params,
}: PageProps<"/campaigns/[campaignId]/intelligence">) {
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
      <IntelligenceLoader params={params} />
    </Suspense>
  );
}
