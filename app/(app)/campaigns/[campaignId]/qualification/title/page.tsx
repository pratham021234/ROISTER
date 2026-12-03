import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SkeletonCard } from "@/components/ui";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";
import { TitleQualificationWorkspace } from "@/features/qualification/components/title-qualification-workspace";
import {
  getTitleQualificationStatus,
  listTitleQualificationResults,
} from "@/features/qualification/server/title-qualification-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness } from "@/lib/env";

export const metadata: Metadata = {
  title: "Title Fit Qualification",
  description:
    "Qualify eligible decision-maker job titles against your approved ICP and Title Fit Prompt.",
};

async function TitleQualificationLoader({ params }: { params: Promise<{ campaignId: string }> }) {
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

  let status;
  try {
    status = await getTitleQualificationStatus(campaignId, workspaceScope);
  } catch (err) {
    if (err instanceof CampaignNotFoundError) {
      notFound();
    }
    throw err;
  }

  const initialPage = status.job
    ? await listTitleQualificationResults({
        campaignId,
        workspaceId: workspaceScope,
        jobId: status.job.id,
        filter: "ALL",
        page: 1,
        pageSize: 20,
      })
    : null;

  return (
    <TitleQualificationWorkspace
      initialStatus={status}
      geminiConfigured={readiness.geminiConfigured}
      initialResults={initialPage?.items}
      initialPagination={initialPage?.pagination}
    />
  );
}

export default function TitleQualificationPage({
  params,
}: PageProps<"/campaigns/[campaignId]/qualification/title">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      }
    >
      <TitleQualificationLoader params={params} />
    </Suspense>
  );
}
