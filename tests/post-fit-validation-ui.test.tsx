import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/campaigns/cmp_1/validation",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href, ...props }, children),
}));

import { PostFitValidationWorkspace } from "@/features/validation/components/post-fit-validation-workspace";
import type {
  PostFitValidationResultDetail,
  PostFitValidationResultSummary,
  PostFitValidationStatusData,
} from "@/features/validation/server/post-fit-validation-service";

function renderWorkspace(
  status: PostFitValidationStatusData,
  initialResults?: PostFitValidationResultSummary[],
  initialDetail?: PostFitValidationResultDetail | null
): string {
  return renderToStaticMarkup(
    React.createElement(
      ToastProvider,
      null,
      React.createElement(PostFitValidationWorkspace, {
        initialStatus: status,
        initialResults,
        initialDetail,
      })
    )
  );
}

const BASE_PREREQS: PostFitValidationStatusData["prerequisites"] = {
  companyFitCompleted: true,
  companyQualificationJobId: "cjob_1",
  titleFitCompleted: true,
  titleQualificationJobId: "tjob_1",
  companyPromptVersionNumber: 1,
  titlePromptVersionNumber: 1,
  hasEligibleLeads: true,
  eligibleLeadsCount: 25,
  excludedByCompanyFitCount: 8,
  excludedByTitleFitCount: 12,
};

describe("PostFitValidationWorkspace UI states", () => {
  it("renders empty state, prerequisite checks, and exclusion notes cleanly", () => {
    const html = renderWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 Outbound",
      prerequisites: {
        ...BASE_PREREQS,
        titleFitCompleted: false,
      },
      job: null,
    });

    expect(html).toContain("Post-Fit Eligibility &amp; Qualification Runs");
    expect(html).toContain("No post-fit validation run started yet");
    expect(html).toContain("Excluded prior to post-fit checks: 8 companies");
  });

  it("renders paused progress, resume action, results table, and detail inspection drawer", () => {
    const sampleResults: PostFitValidationResultSummary[] = [
      {
        id: "pfv_1",
        jobId: "pjob_1",
        leadId: "l_1",
        companyIdentityId: "cid_1",
        companyQualificationId: "cq_1",
        titleQualificationId: "tq_1",
        sequenceNumber: 1,
        status: "COMPLETED",
        originalEmail: "mary@acme.io",
        emailDomain: "acme.io",
        originalCompanyDomain: "https://www.acme.com",
        normalizedCompanyDomain: "acme.com",
        personalEmailResult: "CORPORATE_EMAIL",
        domainMatchResult: "CROSS_TLD_MATCH",
        domainMatchExplanation: "Conservative root-name match ('acme') across different TLDs.",
        originalPersonName: "Dr. Mary Ann",
        cleanedPersonName: "Mary",
        personNameCleanNotes: "honorific prefix removed; retained first word per assignment rule",
        originalCompanyName: "Acme Inc",
        cleanedCompanyName: "Acme",
        companyNameCleanNotes: "legal suffix removed",
        overallStatus: "PASSED",
        rejectionReason: null,
        errorCode: null,
        errorMessage: null,
        retryCount: 0,
        validatedAt: new Date().toISOString(),
      },
      {
        id: "pfv_2",
        jobId: "pjob_1",
        leadId: "l_2",
        companyIdentityId: "cid_2",
        companyQualificationId: "cq_2",
        titleQualificationId: "tq_2",
        sequenceNumber: 2,
        status: "COMPLETED",
        originalEmail: "jane@gmail.com",
        emailDomain: "gmail.com",
        originalCompanyDomain: "acme.com",
        normalizedCompanyDomain: "acme.com",
        personalEmailResult: "PERSONAL_EMAIL_REJECTED",
        domainMatchResult: "MISMATCH",
        domainMatchExplanation:
          "Email domain 'gmail.com' does not match company domain 'acme.com'.",
        originalPersonName: "Jane Smith",
        cleanedPersonName: "Jane Smith",
        personNameCleanNotes: "Preserved clean name.",
        originalCompanyName: "TFWW, Inc (TForce Worldwide)",
        cleanedCompanyName: "TForce Worldwide",
        companyNameCleanNotes: "resolved parenthetical brand alias",
        overallStatus: "REJECTED",
        rejectionReason: "PERSONAL_EMAIL",
        errorCode: null,
        errorMessage: null,
        retryCount: 0,
        validatedAt: new Date().toISOString(),
      },
    ];

    const detail: PostFitValidationResultDetail = {
      ...sampleResults[0]!,
      checkDetails: {},
      companyQualification: {
        id: "cq_1",
        fitStatus: "STRONG_FIT",
        score: 88,
        verdict: "Strong B2B SaaS fit",
      },
      titleQualification: {
        id: "tq_1",
        classification: "FIT",
        originalJobTitle: "CTO",
        evaluatedTitle: "CTO",
        matchedDecisionMakerCategory: "Engineering Leadership",
      },
    };

    const htmlPaused = renderWorkspace(
      {
        campaignId: "cmp_1",
        campaignName: "Q4 Outbound",
        prerequisites: BASE_PREREQS,
        job: {
          id: "pjob_1",
          companyQualificationJobId: "cjob_1",
          titleQualificationJobId: "tjob_1",
          status: "PAUSED",
          totalEligibleLeads: 25,
          processedLeads: 15,
          passedCount: 10,
          rejectedPersonalEmailCount: 2,
          rejectedDomainMismatchCount: 2,
          unverifiableCount: 1,
          failedCount: 0,
          batchSize: 15,
          currentBatch: 1,
          lastCompletedCheckpoint: 15,
          pauseRequested: true,
          cancelRequested: false,
          errorSummary: "Paused manually. Resume to continue from the last completed checkpoint.",
          startedAt: new Date().toISOString(),
          completedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          breakdown: {
            PASSED: 10,
            PERSONAL_EMAIL: 2,
            DOMAIN_MISMATCH: 2,
            UNVERIFIABLE: 1,
            FAILED: 0,
            PENDING: 10,
          },
        },
      },
      sampleResults,
      detail
    );

    expect(htmlPaused).toContain("Paused");
    expect(htmlPaused).toContain("Resume (10 left)");
    expect(htmlPaused).toContain("Dr. Mary Ann");
    expect(htmlPaused).toContain("Mary");
    expect(htmlPaused).toContain("TForce Worldwide");
    expect(htmlPaused).toContain("PERSONAL_EMAIL");
    expect(htmlPaused).toContain("Person Name Cleaning");
    expect(htmlPaused).toContain("Upstream Company Qualification");
    expect(htmlPaused).toContain("Upstream Title Qualification");
  });

  it("renders completed-with-errors retry control and metric breakdown", () => {
    const htmlCompletedWithErrors = renderWorkspace({
      campaignId: "cmp_1",
      campaignName: "Q4 Outbound",
      prerequisites: BASE_PREREQS,
      job: {
        id: "pjob_2",
        companyQualificationJobId: "cjob_1",
        titleQualificationJobId: "tjob_1",
        status: "COMPLETED_WITH_ERRORS",
        totalEligibleLeads: 25,
        processedLeads: 25,
        passedCount: 18,
        rejectedPersonalEmailCount: 3,
        rejectedDomainMismatchCount: 2,
        unverifiableCount: 1,
        failedCount: 1,
        batchSize: 25,
        currentBatch: 1,
        lastCompletedCheckpoint: 25,
        pauseRequested: false,
        cancelRequested: false,
        errorSummary: null,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        breakdown: {
          PASSED: 18,
          PERSONAL_EMAIL: 3,
          DOMAIN_MISMATCH: 2,
          UNVERIFIABLE: 1,
          FAILED: 1,
          PENDING: 0,
        },
      },
    });

    expect(htmlCompletedWithErrors).toContain("Completed with Errors");
    expect(htmlCompletedWithErrors).toContain("Retry Failed (1)");
    expect(htmlCompletedWithErrors).toContain("Passed All Checks");
    expect(htmlCompletedWithErrors).toContain("Unverifiable Domain");
  });
});
