import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/campaigns/cmp_1/qualification/company",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href, ...props }, children),
}));

import { CompanyQualificationWorkspace } from "@/features/qualification/components/company-qualification-workspace";
import type {
  CompanyQualificationResultDetail,
  CompanyQualificationResultSummary,
  CompanyQualificationStatusData,
} from "@/features/qualification/server/company-qualification-service";

function renderWorkspace(
  status: CompanyQualificationStatusData,
  geminiConfigured = true,
  initialResults?: CompanyQualificationResultSummary[],
  initialDetail?: CompanyQualificationResultDetail | null
): string {
  return renderToStaticMarkup(
    React.createElement(
      ToastProvider,
      null,
      React.createElement(CompanyQualificationWorkspace, {
        initialStatus: status,
        geminiConfigured,
        initialResults,
        initialDetail,
      })
    )
  );
}

const BASE_PREREQS = {
  icpApproved: true,
  companyPromptApproved: true,
  approvedPromptVersionId: "pv_1",
  approvedPromptVersionNumber: 1,
  approvedPromptName: "FinTech Company Fit",
  hasValidLeads: true,
  validLeadsCount: 25,
};

describe("CompanyQualificationWorkspace UI states", () => {
  it("renders empty state and prerequisite guidance cleanly", () => {
    const htmlMissingPrereqs = renderWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 FinTech",
      prerequisites: {
        ...BASE_PREREQS,
        icpApproved: false,
        companyPromptApproved: false,
      },
      job: null,
    });

    expect(htmlMissingPrereqs).toContain("Prerequisites Required");
    expect(htmlMissingPrereqs).toContain("No company qualification run started yet");
  });

  it("renders running/partial completion state with resume controls", () => {
    const htmlPartial = renderWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 FinTech",
      prerequisites: BASE_PREREQS,
      job: {
        id: "qjob_1",
        status: "PAUSED",
        totalCompanies: 20,
        processedCompanies: 10,
        successfulCompanies: 10,
        failedCompanies: 0,
        batchSize: 10,
        currentBatch: 1,
        lastCompletedCheckpoint: 10,
        promptVersionId: "pv_1",
        promptVersionNumber: 1,
        promptName: "FinTech Company Fit",
        pauseRequested: true,
        cancelRequested: false,
        errorSummary: "Paused automatically because Gemini API quota was exhausted.",
        startedAt: new Date().toISOString(),
        completedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        breakdown: {
          STRONG_FIT: 4,
          POTENTIAL_FIT: 3,
          POOR_FIT: 2,
          INSUFFICIENT_INFORMATION: 1,
          FAILED: 0,
          PENDING: 10,
        },
      },
    });

    expect(htmlPartial).toContain("Paused");
    expect(htmlPartial).toContain("Resume (10 left)");
    expect(htmlPartial).toContain("10 / 20 companies (50%)");
  });

  it("renders completed state with failures, retry button, filters, and search", () => {
    const htmlCompletedWithErrors = renderWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 FinTech",
      prerequisites: BASE_PREREQS,
      job: {
        id: "qjob_2",
        status: "COMPLETED_WITH_ERRORS",
        totalCompanies: 12,
        processedCompanies: 12,
        successfulCompanies: 10,
        failedCompanies: 2,
        batchSize: 10,
        currentBatch: 2,
        lastCompletedCheckpoint: 12,
        promptVersionId: "pv_1",
        promptVersionNumber: 1,
        promptName: "FinTech Company Fit",
        pauseRequested: false,
        cancelRequested: false,
        errorSummary: null,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        breakdown: {
          STRONG_FIT: 5,
          POTENTIAL_FIT: 2,
          POOR_FIT: 2,
          INSUFFICIENT_INFORMATION: 1,
          FAILED: 2,
          PENDING: 0,
        },
      },
    });

    expect(htmlCompletedWithErrors).toContain("Completed with Errors");
    expect(htmlCompletedWithErrors).toContain("Retry Failed (2)");
    expect(htmlCompletedWithErrors).toContain("Strong Fit");
    expect(htmlCompletedWithErrors).toContain("Insufficient Info");
    expect(htmlCompletedWithErrors).toContain("Search company or domain...");
    expect(htmlCompletedWithErrors).toContain(
      "not independently verified external company research"
    );
  });

  it("renders INSUFFICIENT_INFORMATION as Not Scored without low-fit numbers, supports refresh-while-running resume, cancelled state, and detail drawer", () => {
    const sampleResults: CompanyQualificationResultSummary[] = [
      {
        id: "cq_sparse",
        jobId: "qjob_3",
        companyIdentityId: "cid_1",
        sequenceNumber: 1,
        status: "COMPLETED",
        fitStatus: "INSUFFICIENT_INFORMATION",
        score: null,
        confidence: "LOW",
        verdict: "Insufficient information to score reliably.",
        keySignal: "Missing industry and company size",
        errorCode: null,
        errorMessage: null,
        retryCount: 0,
        evaluatedAt: new Date().toISOString(),
        promptVersionId: "pv_1",
        promptVersionNumber: 1,
        company: {
          originalName: "Mystery Corp",
          normalizedName: "mystery corp",
          normalizedDomain: "mystery.co",
          originalDomain: "mystery.co",
          industry: null,
          employeeCount: null,
          revenue: null,
          location: null,
          contactCount: 2,
        },
      },
      {
        id: "cq_poor",
        jobId: "qjob_3",
        companyIdentityId: "cid_2",
        sequenceNumber: 2,
        status: "COMPLETED",
        fitStatus: "POOR_FIT",
        score: 18,
        confidence: "HIGH",
        verdict: "Explicit agency exclusion.",
        keySignal: "Marketing agency excluded",
        errorCode: null,
        errorMessage: null,
        retryCount: 0,
        evaluatedAt: new Date().toISOString(),
        promptVersionId: "pv_1",
        promptVersionNumber: 1,
        company: {
          originalName: "Agency Partners",
          normalizedName: "agency partners",
          normalizedDomain: "agency.co",
          originalDomain: "agency.co",
          industry: "Marketing",
          employeeCount: "40",
          revenue: null,
          location: "US",
          contactCount: 1,
        },
      },
    ];

    const detail: CompanyQualificationResultDetail = {
      ...sampleResults[0]!,
      reasoningSummary: "Only domain and contact count were present in imported CSV.",
      criterionEvaluations: [
        {
          criterionName: "Industry Fit",
          criterionType: "industry",
          result: "UNKNOWN",
          explanation: "Industry missing from CSV.",
          evidence: null,
          confidence: "LOW",
        },
      ],
      positiveSignals: [],
      negativeSignals: [],
      missingInformation: ["Industry", "Employee Count"],
      supportingEvidence: [],
      disqualificationReasons: [],
      uncertaintyNotes: "Critical ICP fields missing.",
      model: "gemini-2.5-flash",
      promptName: "FinTech Company Fit",
      companyDescription: null,
    };

    const htmlRunningWithDrawer = renderWorkspace(
      {
        campaignId: "cmp_1",
        campaignName: "Q4 FinTech",
        prerequisites: BASE_PREREQS,
        job: {
          id: "qjob_3",
          status: "RUNNING",
          totalCompanies: 5,
          processedCompanies: 2,
          successfulCompanies: 2,
          failedCompanies: 0,
          batchSize: 2,
          currentBatch: 1,
          lastCompletedCheckpoint: 2,
          promptVersionId: "pv_1",
          promptVersionNumber: 1,
          promptName: "FinTech Company Fit",
          pauseRequested: false,
          cancelRequested: false,
          errorSummary: null,
          startedAt: new Date().toISOString(),
          completedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          breakdown: {
            STRONG_FIT: 0,
            POTENTIAL_FIT: 0,
            POOR_FIT: 1,
            INSUFFICIENT_INFORMATION: 1,
            FAILED: 0,
            PENDING: 3,
          },
        },
      },
      true,
      sampleResults,
      detail
    );

    expect(htmlRunningWithDrawer).toContain("Resume (3 left)");
    expect(htmlRunningWithDrawer).toContain("Not Scored");
    expect(htmlRunningWithDrawer).toContain("Not Scored (Insufficient Data)");
    expect(htmlRunningWithDrawer).toContain("18/100");
    expect(htmlRunningWithDrawer).toContain("Confidence: LOW");
    expect(htmlRunningWithDrawer).toContain("Criterion-by-Criterion Evaluation");

    const htmlCancelled = renderWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 FinTech",
      prerequisites: BASE_PREREQS,
      job: {
        id: "qjob_4",
        status: "CANCELLED",
        totalCompanies: 5,
        processedCompanies: 2,
        successfulCompanies: 2,
        failedCompanies: 0,
        batchSize: 2,
        currentBatch: 1,
        lastCompletedCheckpoint: 2,
        promptVersionId: "pv_1",
        promptVersionNumber: 1,
        promptName: "FinTech Company Fit",
        pauseRequested: false,
        cancelRequested: true,
        errorSummary: null,
        startedAt: new Date().toISOString(),
        completedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        breakdown: {
          STRONG_FIT: 2,
          POTENTIAL_FIT: 0,
          POOR_FIT: 0,
          INSUFFICIENT_INFORMATION: 0,
          FAILED: 0,
          PENDING: 3,
        },
      },
    });

    expect(htmlCancelled).toContain("Cancelled");
    expect(htmlCancelled).not.toContain("Resume (3 left)");
    expect(htmlCancelled).toContain("Run New Qualification");
  });
});
