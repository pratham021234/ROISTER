import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/campaigns/cmp_1/qualified",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href, ...props }, children),
}));

import { FinalQualificationWorkspace } from "@/features/final/components/final-qualification-workspace";
import type {
  FinalQualificationStatusData,
  FinalQualifiedLeadDetail,
  FinalQualifiedLeadSummary,
} from "@/features/final/server/final-qualification-service";

function renderFinalWorkspace(
  status: FinalQualificationStatusData,
  initialResults?: FinalQualifiedLeadSummary[],
  initialDetail?: FinalQualifiedLeadDetail | null
): string {
  return renderToStaticMarkup(
    React.createElement(
      ToastProvider,
      null,
      React.createElement(FinalQualificationWorkspace, {
        initialStatus: status,
        initialResults,
        initialDetail,
      })
    )
  );
}

const BASE_STATUS: Omit<FinalQualificationStatusData, "job"> = {
  campaignId: "cmp_1",
  campaignName: "Q4 Enterprise SaaS",
  prerequisites: {
    importCompleted: true,
    companyFitCompleted: true,
    titleFitCompleted: true,
    postFitValidationCompleted: true,
    upstreamConsistent: true,
    consistencyError: null,
    importJobId: "imp_1",
    companyQualificationJobId: "cjob_1",
    titleQualificationJobId: "tjob_1",
    postFitValidationJobId: "pjob_1",
    companyPromptVersionId: "cpv_1",
    companyPromptVersionNumber: 1,
    companyPromptName: "Company Fit v1",
    titlePromptVersionId: "tpv_1",
    titlePromptVersionNumber: 2,
    titlePromptName: "Title Fit v2",
    hasEligibleLeads: true,
    eligibleLeadsCount: 18,
  },
  funnel: {
    importJobId: "imp_1",
    companyQualificationJobId: "cjob_1",
    titleQualificationJobId: "tjob_1",
    postFitValidationJobId: "pjob_1",
    finalQualificationJobId: null,
    totalImportedLeads: 100,
    blankEmailExclusions: 5,
    malformedEmailExclusions: 3,
    duplicateEmailExclusions: 2,
    remainingAfterPreprocessing: 90,
    companyFitStrongOrPotentialCompanies: 20,
    companyFitPoorOrInsufficientCompanies: 15,
    companyFitFailedCompanies: 0,
    leadsExcludedAtCompanyOrTitleGate: 40,
    titleFitCount: 25,
    titleNoFitCount: 25,
    titleFailedCount: 0,
    personalEmailExclusions: 4,
    domainMismatchExclusions: 2,
    unverifiableValidationRecords: 1,
    postFitPassedCount: 18,
    postFitFailedCount: 0,
    totalEligibleForFinal: 18,
    finalQualifiedLeads: 18,
    finalExcludedLeads: 82,
    finalFailedRecords: 0,
    isFrozenSnapshot: true,
    reconciliationNotes: ["Reconciled cleanly without double-counting."],
  },
};

describe("FinalQualificationWorkspace UI states", () => {
  it("renders empty state, upstream consistency warning, and funnel reconciliation counts", () => {
    const html = renderFinalWorkspace({
      ...BASE_STATUS,
      prerequisites: {
        ...BASE_STATUS.prerequisites,
        upstreamConsistent: false,
        consistencyError: "Title Fit run is behind Company Fit run.",
      },
      job: null,
    });

    expect(html).toContain("No final qualified run started yet");
    expect(html).toContain("Title Fit run is behind Company Fit run.");
    expect(html).toContain("Campaign Funnel Reconciliation");
    expect(html).toContain("Total imported leads: 100");
    expect(html).toContain("Personal email exclusions: 4");
  });

  it("renders completed snapshot with Export CSV download link, qualified table, and audit detail drawer", () => {
    const sampleResults: FinalQualifiedLeadSummary[] = [
      {
        id: "fql_1",
        jobId: "fjob_1",
        leadId: "l_1",
        sequenceNumber: 1,
        status: "COMPLETED",
        decision: "QUALIFIED",
        originalPersonName: "Dr. Mary Ann",
        cleanedPersonName: "Mary",
        originalJobTitle: "CTO",
        evaluatedJobTitle: "CTO",
        originalCompanyName: "Acme Inc",
        cleanedCompanyName: "Acme",
        email: "mary@acme.io",
        emailDomain: "acme.io",
        companyDomain: "acme.com",
        companyFitStatus: "STRONG_FIT",
        companyFitScore: 90,
        titleFitClassification: "FIT",
        matchedDecisionMakerCategory: "Engineering Leadership",
        personalEmailResult: "CORPORATE_EMAIL",
        domainMatchResult: "CROSS_TLD_MATCH",
        postFitOverallStatus: "PASSED",
        companyPromptVersionNumber: 1,
        titlePromptVersionNumber: 2,
        qualifiedAt: "2026-12-03T12:00:00.000Z",
        errorCode: null,
        errorMessage: null,
        retryCount: 0,
      },
    ];

    const detail: FinalQualifiedLeadDetail = {
      ...sampleResults[0]!,
      importJobId: "imp_1",
      companyQualificationId: "cq_1",
      titleQualificationId: "tq_1",
      postFitValidationId: "pf_1",
      companyFitReasoning: "Aligned B2B SaaS metrics.",
      titleFitReasoning: "Exact CTO persona match.",
      domainMatchExplanation: "Root match across .io/.com",
      companyPromptVersionId: "cpv_1",
      companyPromptName: "Company Fit v1",
      titlePromptVersionId: "tpv_1",
      titlePromptName: "Title Fit v2",
      auditMetadata: {},
    };

    const htmlCompleted = renderFinalWorkspace(
      {
        ...BASE_STATUS,
        job: {
          id: "fjob_1",
          importJobId: "imp_1",
          companyQualificationJobId: "cjob_1",
          titleQualificationJobId: "tjob_1",
          postFitValidationJobId: "pjob_1",
          companyPromptVersionId: "cpv_1",
          companyPromptVersionNumber: 1,
          companyPromptName: "Company Fit v1",
          titlePromptVersionId: "tpv_1",
          titlePromptVersionNumber: 2,
          titlePromptName: "Title Fit v2",
          status: "COMPLETED",
          totalEligibleLeads: 18,
          processedLeads: 18,
          qualifiedCount: 18,
          excludedCount: 82,
          failedCount: 0,
          batchSize: 100,
          currentBatch: 1,
          lastCompletedCheckpoint: 18,
          pauseRequested: false,
          cancelRequested: false,
          errorSummary: null,
          startedAt: "2026-12-03T11:59:00.000Z",
          completedAt: "2026-12-03T12:00:00.000Z",
          createdAt: "2026-12-03T11:59:00.000Z",
          updatedAt: "2026-12-03T12:00:00.000Z",
        },
      },
      sampleResults,
      detail
    );

    expect(htmlCompleted).toContain("Export CSV (18)");
    expect(htmlCompleted).toContain("/api/campaigns/cmp_1/final/export?jobId=fjob_1");
    expect(htmlCompleted).toContain("Engineering Leadership");
    expect(htmlCompleted).toContain("Dr. Mary Ann");
    expect(htmlCompleted).toContain("Frozen Upstream Provenance &amp; Prompt Versions");
    expect(htmlCompleted).toContain("Company Prompt: Company Fit v1 (v1, id=cpv_1)");
  });
});
