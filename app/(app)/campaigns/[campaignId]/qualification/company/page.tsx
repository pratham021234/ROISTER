import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SkeletonCard } from "@/components/ui";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";
import { CompanyQualificationWorkspace } from "@/features/qualification/components/company-qualification-workspace";
import { getCompanyQualificationStatus } from "@/features/qualification/server/company-qualification-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness } from "@/lib/env";

export const metadata: Metadata = {
  title: "Company Fit Qualification",
  description:
    "Evaluate deduplicated campaign companies against your approved ICP and Company Fit Prompt.",
};

async function CompanyQualificationLoader({ params }: { params: Promise<{ campaignId: string }> }) {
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
    status = await getCompanyQualificationStatus(campaignId, workspaceScope);
  } catch (err) {
    if (err instanceof CampaignNotFoundError) {
      notFound();
    }
    throw err;
  }

  return (
    <CompanyQualificationWorkspace
      initialStatus={status}
      geminiConfigured={readiness.geminiConfigured}
    />
  );
}

export default function CompanyQualificationPage({
  params,
}: PageProps<"/campaigns/[campaignId]/qualification/company">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      }
    >
      <CompanyQualificationLoader params={params} />
    </Suspense>
  );
}
