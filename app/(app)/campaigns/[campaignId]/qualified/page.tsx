import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SkeletonCard } from "@/components/ui";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";
import { FinalQualificationWorkspace } from "@/features/final/components/final-qualification-workspace";
import {
  getFinalQualificationStatus,
  listFinalQualifiedLeads,
} from "@/features/final/server/final-qualification-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";

export const metadata: Metadata = {
  title: "Qualified Leads & CSV Export",
  description:
    "Review leads that passed every qualification and validation gate, reconcile campaign funnel metrics, and export verified CSV lists.",
};

async function FinalQualificationLoader({ params }: { params: Promise<{ campaignId: string }> }) {
  await connection();
  const [{ campaignId }, dbStatus, { workspaceScope }] = await Promise.all([
    params,
    checkDatabaseConnection(),
    requireWorkspaceContext(),
  ]);

  if (!dbStatus.connected) {
    notFound();
  }

  let status;
  try {
    status = await getFinalQualificationStatus(campaignId, workspaceScope);
  } catch (err) {
    if (err instanceof CampaignNotFoundError) {
      notFound();
    }
    throw err;
  }

  const initialPage = status.job
    ? await listFinalQualifiedLeads({
        campaignId,
        workspaceId: workspaceScope,
        jobId: status.job.id,
        filter: "ALL",
        page: 1,
        pageSize: 20,
      })
    : null;

  return (
    <FinalQualificationWorkspace
      initialStatus={status}
      initialResults={initialPage?.items}
      initialPagination={initialPage?.pagination}
    />
  );
}

export default function FinalQualifiedLeadsPage({
  params,
}: PageProps<"/campaigns/[campaignId]/qualified">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      }
    >
      <FinalQualificationLoader params={params} />
    </Suspense>
  );
}
