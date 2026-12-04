import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ToastProvider } from "@/components/ui/toast";

const mockLeadRows = new Map<string, Record<string, unknown>>();
const mockCampaigns = new Map<string, { id: string; workspaceId: string; name: string }>();

vi.mock("@/lib/db", () => ({
  getDb: () => ({
    campaign: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; workspaceId: string } }) => {
        const found = mockCampaigns.get(where.id);
        if (!found || found.workspaceId !== where.workspaceId) return null;
        return found;
      }),
    },
    lead: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; campaignId: string } }) => {
        const found = mockLeadRows.get(where.id);
        if (!found || found.campaignId !== where.campaignId) return null;
        return found;
      }),
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/campaigns/cmp_1",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href, ...props }, children),
}));

import { GET as getLeadDecisionHandler } from "@/app/api/campaigns/[campaignId]/leads/[leadId]/route";
import { LeadsPreviewTable } from "@/features/campaigns/components/leads-preview-table";
import type { CampaignLeadDecisionDetail } from "@/features/campaigns/server/campaign-service";
import { FinalQualificationWorkspace } from "@/features/final/components/final-qualification-workspace";
import type {
  FinalQualificationStatusData,
  FinalQualifiedLeadDetail,
} from "@/features/final/server/final-qualification-service";

const QUALIFIED_DETAIL: CampaignLeadDecisionDetail = {
  id: "lead_1",
  campaignId: "cmp_1",
  importJobId: "imp_1",
  sourceRowNumber: 1,
  firstName: "Dr. Jane",
  lastName: "Doe",
  fullName: "Dr. Jane Doe",
  jobTitle: "VP Engineering",
  companyName: "Acme Cloud Inc.",
  companyDomain: "acmecloud.io",
  email: "jane@acmecloud.io",
  emailNormalized: "jane@acmecloud.io",
  industry: "Cloud SaaS",
  location: "United States",
  preprocessingStatus: "VALID",
  rejectionReason: null,
  originalData: { Email: "jane@acmecloud.io" },
  companyFit: {
    id: "cq_1",
    jobId: "cjob_1",
    status: "COMPLETED",
    fitStatus: "STRONG_FIT",
    score: 91,
    confidence: "HIGH",
    verdict: "Strong alignment",
    reasoningSummary: "Matches Cloud SaaS and employee count criteria.",
    keySignal: "Cloud SaaS",
    evaluatedAt: "2026-12-04T10:00:00.000Z",
    errorCode: null,
    errorMessage: null,
  },
  titleFit: {
    id: "tq_1",
    jobId: "tjob_1",
    status: "COMPLETED",
    classification: "FIT",
    matchedDecisionMakerCategory: "Engineering Leadership",
    reasoningSummary: "VP Engineering matches decision maker persona.",
    evaluatedJobTitle: "VP Engineering",
    reusedFromId: null,
    evaluatedAt: "2026-12-04T10:05:00.000Z",
    errorCode: null,
    errorMessage: null,
  },
  postFitValidation: {
    id: "pf_1",
    jobId: "pjob_1",
    status: "COMPLETED",
    overallStatus: "PASSED",
    rejectionReason: null,
    personalEmailResult: "CORPORATE_EMAIL",
    domainMatchResult: "EXACT_MATCH",
    emailDomain: "acmecloud.io",
    normalizedCompanyDomain: "acmecloud.io",
    domainMatchExplanation: "Exact domain match (acmecloud.io).",
    originalPersonName: "Dr. Jane Doe",
    cleanedPersonName: "Jane",
    personNameCleanNotes: "Removed honorific prefix 'Dr.'.",
    originalCompanyName: "Acme Cloud Inc.",
    cleanedCompanyName: "Acme Cloud",
    companyNameCleanNotes: "legal suffix removed",
    validatedAt: "2026-12-04T10:06:00.000Z",
    errorCode: null,
    errorMessage: null,
  },
  finalQualification: {
    id: "fq_1",
    jobId: "fjob_1",
    status: "COMPLETED",
    decision: "QUALIFIED",
    cleanedPersonName: "Jane",
    cleanedCompanyName: "Acme Cloud",
    companyPromptName: "Company Fit v1",
    companyPromptVersionNumber: 1,
    titlePromptName: "Title Fit v1",
    titlePromptVersionNumber: 1,
    qualifiedAt: "2026-12-04T10:07:00.000Z",
    errorCode: null,
    errorMessage: null,
  },
};

describe("Lead-level decision transparency API & UI", () => {
  beforeEach(() => {
    mockCampaigns.clear();
    mockLeadRows.clear();

    mockCampaigns.set("cmp_1", {
      id: "cmp_1",
      workspaceId: "default-workspace",
      name: "Campaign 1",
    });

    mockCampaigns.set("cmp_foreign", {
      id: "cmp_foreign",
      workspaceId: "other-workspace",
      name: "Other Workspace Campaign",
    });

    mockLeadRows.set("lead_1", {
      id: "lead_1",
      campaignId: "cmp_1",
      importJobId: "imp_1",
      sourceRowNumber: 1,
      firstName: "Dr. Jane",
      lastName: "Doe",
      fullName: "Dr. Jane Doe",
      jobTitle: "VP Engineering",
      companyName: "Acme Cloud Inc.",
      companyDomain: "acmecloud.io",
      email: "jane@acmecloud.io",
      emailNormalized: "jane@acmecloud.io",
      industry: "Cloud SaaS",
      location: "United States",
      preprocessingStatus: "VALID",
      rejectionReason: null,
      originalData: { Email: "jane@acmecloud.io" },
      companyIdentity: {
        qualifications: [
          {
            id: "cq_1",
            jobId: "cjob_1",
            status: "COMPLETED",
            fitStatus: "STRONG_FIT",
            score: 91,
            confidence: "HIGH",
            verdict: "Strong alignment",
            reasoningSummary: "Matches Cloud SaaS and employee count criteria.",
            keySignal: "Cloud SaaS",
            evaluatedAt: new Date("2026-12-04T10:00:00.000Z"),
            errorCode: null,
            errorMessage: null,
          },
        ],
      },
      titleQuals: [
        {
          id: "tq_1",
          jobId: "tjob_1",
          status: "COMPLETED",
          classification: "FIT",
          matchedDecisionMakerCategory: "Engineering Leadership",
          reasoningSummary: "VP Engineering matches decision maker persona.",
          evaluatedTitle: "VP Engineering",
          reusedFromId: null,
          evaluatedAt: new Date("2026-12-04T10:05:00.000Z"),
          errorCode: null,
          errorMessage: null,
        },
      ],
      postFitVals: [
        {
          id: "pf_1",
          jobId: "pjob_1",
          status: "COMPLETED",
          overallStatus: "PASSED",
          rejectionReason: null,
          personalEmailResult: "CORPORATE_EMAIL",
          domainMatchResult: "EXACT_MATCH",
          emailDomain: "acmecloud.io",
          normalizedCompanyDomain: "acmecloud.io",
          domainMatchExplanation: "Exact domain match (acmecloud.io).",
          originalPersonName: "Dr. Jane Doe",
          cleanedPersonName: "Jane",
          personNameCleanNotes: "Removed honorific prefix 'Dr.'.",
          originalCompanyName: "Acme Cloud Inc.",
          cleanedCompanyName: "Acme Cloud",
          companyNameCleanNotes: "legal suffix removed",
          validatedAt: new Date("2026-12-04T10:06:00.000Z"),
          errorCode: null,
          errorMessage: null,
        },
      ],
      finalQualLeads: [
        {
          id: "fq_1",
          jobId: "fjob_1",
          status: "COMPLETED",
          decision: "QUALIFIED",
          cleanedPersonName: "Jane",
          cleanedCompanyName: "Acme Cloud",
          companyPromptName: "Company Fit v1",
          companyPromptVersionNumber: 1,
          titlePromptName: "Title Fit v1",
          titlePromptVersionNumber: 1,
          qualifiedAt: new Date("2026-12-04T10:07:00.000Z"),
          errorCode: null,
          errorMessage: null,
        },
      ],
    });

    mockLeadRows.set("lead_rejected", {
      id: "lead_rejected",
      campaignId: "cmp_1",
      importJobId: "imp_1",
      sourceRowNumber: 2,
      firstName: "Bob",
      lastName: "Smith",
      fullName: "Bob Smith",
      jobTitle: "CTO",
      companyName: "Personal Co",
      companyDomain: "personalco.com",
      email: null,
      emailNormalized: null,
      industry: "Software",
      location: "US",
      preprocessingStatus: "REJECTED_BLANK_EMAIL",
      rejectionReason: "Blank email address",
      originalData: {},
      companyIdentity: null,
      titleQuals: [],
      postFitVals: [],
      finalQualLeads: [],
    });
  });

  it("returns exact persisted decision chain for qualified and upstream-rejected leads without fabricating missing stages", async () => {
    const res1 = await getLeadDecisionHandler(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/leads/lead_1"),
      { params: Promise.resolve({ campaignId: "cmp_1", leadId: "lead_1" }) }
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.ok).toBe(true);
    expect(body1.data.lead.preprocessingStatus).toBe("VALID");
    expect(body1.data.lead.companyFit.fitStatus).toBe("STRONG_FIT");
    expect(body1.data.lead.titleFit.classification).toBe("FIT");
    expect(body1.data.lead.postFitValidation.personalEmailResult).toBe("CORPORATE_EMAIL");
    expect(body1.data.lead.postFitValidation.domainMatchResult).toBe("EXACT_MATCH");
    expect(body1.data.lead.postFitValidation.cleanedPersonName).toBe("Jane");
    expect(body1.data.lead.finalQualification.decision).toBe("QUALIFIED");

    const res2 = await getLeadDecisionHandler(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/leads/lead_rejected"),
      { params: Promise.resolve({ campaignId: "cmp_1", leadId: "lead_rejected" }) }
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.data.lead.preprocessingStatus).toBe("REJECTED_BLANK_EMAIL");
    expect(body2.data.lead.companyFit).toBeNull();
    expect(body2.data.lead.titleFit).toBeNull();
    expect(body2.data.lead.postFitValidation).toBeNull();
    expect(body2.data.lead.finalQualification).toBeNull();

    const resForeign = await getLeadDecisionHandler(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_foreign/leads/lead_1"),
      { params: Promise.resolve({ campaignId: "cmp_foreign", leadId: "lead_1" }) }
    );
    expect(resForeign.status).toBe(404);
  });

  it("renders all 7 lead transparency sections in LeadsPreviewTable and FinalQualificationWorkspace detail drawers", () => {
    const previewHtml = renderToStaticMarkup(
      React.createElement(LeadsPreviewTable, {
        campaignId: "cmp_1",
        refreshKey: 0,
        initialDetail: QUALIFIED_DETAIL,
      })
    );

    expect(previewHtml).toContain("1. Preprocessing Result");
    expect(previewHtml).toContain("2. Company Fit Result &amp; Reason");
    expect(previewHtml).toContain("3. Title Fit Result &amp; Reason");
    expect(previewHtml).toContain("4 &amp; 5. Personal Email &amp; Company Domain Validation");
    expect(previewHtml).toContain("6. Name &amp; Company Cleaning Results");
    expect(previewHtml).toContain("7. Final Qualification Decision");
    expect(previewHtml).toContain("Matches Cloud SaaS and employee count criteria.");
    expect(previewHtml).toContain("CORPORATE_EMAIL");
    expect(previewHtml).toContain("EXACT_MATCH");
    expect(previewHtml).toContain("Acme Cloud");

    const finalDetail: FinalQualifiedLeadDetail = {
      id: "fq_1",
      jobId: "fjob_1",
      importJobId: "imp_1",
      leadId: "lead_1",
      companyQualificationId: "cq_1",
      titleQualificationId: "tq_1",
      postFitValidationId: "pf_1",
      sequenceNumber: 1,
      status: "COMPLETED",
      decision: "QUALIFIED",
      originalPersonName: "Dr. Jane Doe",
      cleanedPersonName: "Jane",
      originalJobTitle: "VP Engineering",
      evaluatedJobTitle: "VP Engineering",
      originalCompanyName: "Acme Cloud Inc.",
      cleanedCompanyName: "Acme Cloud",
      email: "jane@acmecloud.io",
      emailDomain: "acmecloud.io",
      companyDomain: "acmecloud.io",
      companyFitStatus: "STRONG_FIT",
      companyFitScore: 91,
      companyFitReasoning: "Matches Cloud SaaS and employee count criteria.",
      titleFitClassification: "FIT",
      matchedDecisionMakerCategory: "Engineering Leadership",
      titleFitReasoning: "VP Engineering matches decision maker persona.",
      personalEmailResult: "CORPORATE_EMAIL",
      domainMatchResult: "EXACT_MATCH",
      domainMatchExplanation: "Exact domain match (acmecloud.io).",
      postFitOverallStatus: "PASSED",
      companyPromptVersionId: "cpv_1",
      companyPromptVersionNumber: 1,
      companyPromptName: "Company Fit v1",
      titlePromptVersionId: "tpv_1",
      titlePromptVersionNumber: 1,
      titlePromptName: "Title Fit v1",
      auditMetadata: {},
      qualifiedAt: "2026-12-04T10:07:00.000Z",
      retryCount: 0,
      errorCode: null,
      errorMessage: null,
    };

    const status: FinalQualificationStatusData = {
      campaignId: "cmp_1",
      campaignName: "Campaign 1",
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
        titlePromptVersionNumber: 1,
        titlePromptName: "Title Fit v1",
        hasEligibleLeads: true,
        eligibleLeadsCount: 1,
      },
      funnel: {
        importJobId: "imp_1",
        companyQualificationJobId: "cjob_1",
        titleQualificationJobId: "tjob_1",
        postFitValidationJobId: "pjob_1",
        finalQualificationJobId: "fjob_1",
        totalImportedLeads: 2,
        blankEmailExclusions: 1,
        malformedEmailExclusions: 0,
        duplicateEmailExclusions: 0,
        remainingAfterPreprocessing: 1,
        companyFitStrongOrPotentialCompanies: 1,
        companyFitPoorOrInsufficientCompanies: 0,
        companyFitFailedCompanies: 0,
        leadsExcludedAtCompanyOrTitleGate: 0,
        titleFitCount: 1,
        titleNoFitCount: 0,
        titleFailedCount: 0,
        personalEmailExclusions: 0,
        domainMismatchExclusions: 0,
        unverifiableValidationRecords: 0,
        postFitPassedCount: 1,
        postFitFailedCount: 0,
        totalEligibleForFinal: 1,
        finalQualifiedLeads: 1,
        finalExcludedLeads: 1,
        finalFailedRecords: 0,
        isFrozenSnapshot: true,
        reconciliationNotes: [],
      },
      job: null,
    };

    const finalHtml = renderToStaticMarkup(
      React.createElement(
        ToastProvider,
        null,
        React.createElement(FinalQualificationWorkspace, {
          initialStatus: status,
          initialResults: [],
          initialDetail: finalDetail,
        })
      )
    );

    expect(finalHtml).toContain("Preprocessing Result");
    expect(finalHtml).toContain("Status: VALID");
    expect(finalHtml).toContain("Final Qualification Decision");
    expect(finalHtml).toContain("Original vs Cleaned Names");
    expect(finalHtml).toContain("Post-Fit Validation Outcomes");
    expect(finalHtml).toContain("Company Fit Result &amp; Reasoning");
    expect(finalHtml).toContain("Title Fit Result &amp; Reasoning");
  });
});
