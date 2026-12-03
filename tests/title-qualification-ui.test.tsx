import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/campaigns/cmp_1/qualification/title",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href, ...props }, children),
}));

import { TitleQualificationWorkspace } from "@/features/qualification/components/title-qualification-workspace";
import type {
  TitleQualificationResultDetail,
  TitleQualificationResultSummary,
  TitleQualificationStatusData,
} from "@/features/qualification/server/title-qualification-service";

function renderTitleWorkspace(
  status: TitleQualificationStatusData,
  geminiConfigured = true,
  initialResults?: TitleQualificationResultSummary[],
  initialDetail?: TitleQualificationResultDetail | null
): string {
  return renderToStaticMarkup(
    React.createElement(
      ToastProvider,
      null,
      React.createElement(TitleQualificationWorkspace, {
        initialStatus: status,
        geminiConfigured,
        initialResults,
        initialDetail,
      })
    )
  );
}

const BASE_PREREQS: TitleQualificationStatusData["prerequisites"] = {
  icpApproved: true,
  companyFitCompleted: true,
  companyQualificationJobId: "cjob_1",
  eligibleCompaniesCount: 12,
  titlePromptApproved: true,
  approvedPromptVersionId: "tpv_1",
  approvedPromptVersionNumber: 1,
  approvedPromptName: "Decision-Maker Title Fit",
  hasEligibleLeads: true,
  eligibleLeadsCount: 40,
  excludedByCompanyFitCount: 15,
  excludedMissingTitleCount: 3,
};

describe("TitleQualificationWorkspace UI states", () => {
  it("renders empty state, prerequisites checklist, and exclusion transparency", () => {
    const html = renderTitleWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 DevTools",
      prerequisites: {
        ...BASE_PREREQS,
        companyFitCompleted: false,
        titlePromptApproved: false,
      },
      job: null,
    });

    expect(html).toContain("Title Fit Prerequisites &amp; Lead Eligibility");
    expect(html).toContain("No title qualification run started yet");
    expect(html).toContain("15 leads from Poor Fit");
    expect(html).toContain("3 leads missing a usable job title");
  });

  it("renders paused progress, resume button, and result detail drawer cleanly", () => {
    const sampleResults: TitleQualificationResultSummary[] = [
      {
        id: "tq_1",
        jobId: "tjob_1",
        leadId: "l_1",
        companyIdentityId: "cid_1",
        companyQualificationId: "cq_1",
        sequenceNumber: 1,
        status: "COMPLETED",
        originalJobTitle: "Chief Technology Officer (CTO)",
        evaluatedTitle: "Chief Technology Officer (CTO)",
        classification: "FIT",
        matchedDecisionMakerCategory: "Engineering Decision-Maker",
        reasoningSummary: "Matches target CTO decision-maker persona in approved ICP.",
        reusedFromId: null,
        errorCode: null,
        errorMessage: null,
        retryCount: 0,
        evaluatedAt: new Date().toISOString(),
        promptVersionId: "tpv_1",
        promptVersionNumber: 1,
        contact: {
          fullName: "Alice Chen",
          firstName: "Alice",
          lastName: "Chen",
          department: "Engineering",
        },
        company: {
          originalName: "CloudStack Inc",
          normalizedDomain: "cloudstack.io",
          industry: "B2B SaaS",
          fitStatus: "STRONG_FIT",
          score: 91,
        },
      },
      {
        id: "tq_2",
        jobId: "tjob_1",
        leadId: "l_2",
        companyIdentityId: "cid_2",
        companyQualificationId: "cq_2",
        sequenceNumber: 2,
        status: "COMPLETED",
        originalJobTitle: "Marketing Manager",
        evaluatedTitle: "Marketing Manager",
        classification: "NO_FIT",
        matchedDecisionMakerCategory: null,
        reasoningSummary: "Marketing role outside target technical buyer personas.",
        reusedFromId: "tq_prev",
        errorCode: null,
        errorMessage: null,
        retryCount: 0,
        evaluatedAt: new Date().toISOString(),
        promptVersionId: "tpv_1",
        promptVersionNumber: 1,
        contact: {
          fullName: "Carol Diaz",
          firstName: "Carol",
          lastName: "Diaz",
          department: "Marketing",
        },
        company: {
          originalName: "LedgerFlow",
          normalizedDomain: "ledgerflow.com",
          industry: "FinTech",
          fitStatus: "POTENTIAL_FIT",
          score: 64,
        },
      },
    ];

    const detail: TitleQualificationResultDetail = {
      ...sampleResults[0]!,
      supportingEvidence: [
        {
          claim: "Direct CTO title match",
          sourceField: "jobTitle",
          observedValue: "Chief Technology Officer (CTO)",
          basis: "observed",
        },
      ],
      uncertaintyNotes: "No ambiguity observed.",
      model: "gemini-2.5-flash",
      promptName: "Decision-Maker Title Fit",
      companyVerdict: "Strong B2B SaaS company alignment.",
      companyReasoningSummary: "Matches ICP size and industry.",
    };

    const htmlPaused = renderTitleWorkspace(
      {
        campaignId: "cmp_1",
        campaignName: "Q4 DevTools",
        prerequisites: BASE_PREREQS,
        job: {
          id: "tjob_1",
          companyQualificationJobId: "cjob_1",
          status: "PAUSED",
          totalEligibleLeads: 40,
          processedLeads: 20,
          fitCount: 12,
          noFitCount: 8,
          failedCount: 0,
          batchSize: 20,
          currentBatch: 1,
          lastCompletedCheckpoint: 20,
          promptVersionId: "tpv_1",
          promptVersionNumber: 1,
          promptName: "Decision-Maker Title Fit",
          pauseRequested: true,
          cancelRequested: false,
          errorSummary: "Paused manually. Resume to continue from the last completed checkpoint.",
          startedAt: new Date().toISOString(),
          completedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          breakdown: {
            FIT: 12,
            NO_FIT: 8,
            FAILED: 0,
            PENDING: 20,
          },
        },
      },
      true,
      sampleResults,
      detail
    );

    expect(htmlPaused).toContain("Paused");
    expect(htmlPaused).toContain("Resume (20 left)");
    expect(htmlPaused).toContain("20 / 40 leads (50%)");
    expect(htmlPaused).toContain("Alice Chen");
    expect(htmlPaused).toContain("Engineering Decision-Maker");
    expect(htmlPaused).toContain("NO FIT");
    expect(htmlPaused).toContain("Associated Company Qualification");
    expect(htmlPaused).toContain("Inspect in Company Fit");
  });

  it("renders completed-with-errors retry button and non-resumable cancelled state", () => {
    const htmlWithErrors = renderTitleWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 DevTools",
      prerequisites: BASE_PREREQS,
      job: {
        id: "tjob_2",
        companyQualificationJobId: "cjob_1",
        status: "COMPLETED_WITH_ERRORS",
        totalEligibleLeads: 10,
        processedLeads: 10,
        fitCount: 5,
        noFitCount: 3,
        failedCount: 2,
        batchSize: 10,
        currentBatch: 1,
        lastCompletedCheckpoint: 10,
        promptVersionId: "tpv_1",
        promptVersionNumber: 1,
        promptName: "Decision-Maker Title Fit",
        pauseRequested: false,
        cancelRequested: false,
        errorSummary: null,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        breakdown: {
          FIT: 5,
          NO_FIT: 3,
          FAILED: 2,
          PENDING: 0,
        },
      },
    });

    expect(htmlWithErrors).toContain("Completed with Errors");
    expect(htmlWithErrors).toContain("Retry Failed (2)");

    const htmlCancelled = renderTitleWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 DevTools",
      prerequisites: BASE_PREREQS,
      job: {
        id: "tjob_3",
        companyQualificationJobId: "cjob_1",
        status: "CANCELLED",
        totalEligibleLeads: 10,
        processedLeads: 4,
        fitCount: 3,
        noFitCount: 1,
        failedCount: 0,
        batchSize: 4,
        currentBatch: 1,
        lastCompletedCheckpoint: 4,
        promptVersionId: "tpv_1",
        promptVersionNumber: 1,
        promptName: "Decision-Maker Title Fit",
        pauseRequested: false,
        cancelRequested: true,
        errorSummary: null,
        startedAt: new Date().toISOString(),
        completedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        breakdown: {
          FIT: 3,
          NO_FIT: 1,
          FAILED: 0,
          PENDING: 6,
        },
      },
    });

    expect(htmlCancelled).toContain("Cancelled");
    expect(htmlCancelled).not.toContain("Resume (6 left)");
    expect(htmlCancelled).toContain("Run New Title Qualification");
  });
});
