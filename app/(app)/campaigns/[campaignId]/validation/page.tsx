import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SkeletonCard } from "@/components/ui";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";
import { PostFitValidationWorkspace } from "@/features/validation/components/post-fit-validation-workspace";
import {
  getPostFitValidationStatus,
  listPostFitValidationResults,
} from "@/features/validation/server/post-fit-validation-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";

export const metadata: Metadata = {
  title: "Post-Fit Checks & Lead Cleaning",
  description:
    "Verify corporate email addresses, match company domains, and clean contact and company names for qualified leads.",
};

async function PostFitValidationLoader({ params }: { params: Promise<{ campaignId: string }> }) {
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
    status = await getPostFitValidationStatus(campaignId, workspaceScope);
  } catch (err) {
    if (err instanceof CampaignNotFoundError) {
      notFound();
    }
    throw err;
  }

  const initialPage = status.job
    ? await listPostFitValidationResults({
        campaignId,
        workspaceId: workspaceScope,
        jobId: status.job.id,
        filter: "ALL",
        page: 1,
        pageSize: 20,
      })
    : null;

  return (
    <PostFitValidationWorkspace
      initialStatus={status}
      initialResults={initialPage?.items}
      initialPagination={initialPage?.pagination}
    />
  );
}

export default function PostFitValidationPage({
  params,
}: PageProps<"/campaigns/[campaignId]/validation">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      }
    >
      <PostFitValidationLoader params={params} />
    </Suspense>
  );
}
