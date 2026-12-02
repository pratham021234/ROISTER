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
import type { CompanyQualificationStatusData } from "@/features/qualification/server/company-qualification-service";

function renderWorkspace(status: CompanyQualificationStatusData, geminiConfigured = true): string {
  return renderToStaticMarkup(
    React.createElement(
      ToastProvider,
      null,
      React.createElement(CompanyQualificationWorkspace, {
        initialStatus: status,
        geminiConfigured,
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
});
