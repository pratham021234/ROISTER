import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SkeletonCard } from "@/components/ui";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";
import { PromptStudioWorkspace } from "@/features/prompts/components/prompt-studio-workspace";
import { getCampaignPromptStudio } from "@/features/prompts/server/prompt-studio-service";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness } from "@/lib/env";

export const metadata: Metadata = {
  title: "Prompt Studio",
  description: "Generate, edit, version, approve, and test Company-Fit and Title-Fit prompts.",
};

async function PromptStudioLoader({ params }: { params: Promise<{ campaignId: string }> }) {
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
    state = await getCampaignPromptStudio(campaignId, workspaceScope);
  } catch (err) {
    if (err instanceof CampaignNotFoundError) {
      notFound();
    }
    throw err;
  }

  return (
    <PromptStudioWorkspace initialState={state} geminiConfigured={readiness.geminiConfigured} />
  );
}

export default function CampaignPromptsPage({
  params,
}: PageProps<"/campaigns/[campaignId]/prompts">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <SkeletonCard />
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <SkeletonCard />
            </div>
            <SkeletonCard />
          </div>
        </div>
      }
    >
      <PromptStudioLoader params={params} />
    </Suspense>
  );
}
