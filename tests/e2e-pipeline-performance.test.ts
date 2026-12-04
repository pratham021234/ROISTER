import { describe, expect, it } from "vitest";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import type { IcpProfile } from "@/lib/ai/schemas/icp-schema";
import { evaluateSingleCompanyFit } from "@/lib/ai/services/company-qualifier";
import { extractStructuredIcp } from "@/lib/ai/services/icp-extraction";
import { executePromptPlaygroundTest } from "@/lib/ai/services/prompt-testing";
import { evaluateSingleTitleFit } from "@/lib/ai/services/title-qualifier";
import { cleanCompanyName, cleanPersonName } from "@/services/cleaning/name-cleaning";
import { deduplicateCompaniesFromLeads } from "@/services/company/company-identity";
import { streamCsvInBatches } from "@/services/csv/csv-parser";
import {
  createPaginatedCsvStream,
  formatQualifiedLeadCsvRow,
  type FinalQualifiedCsvRecord,
} from "@/services/export/csv-export";
import {
  buildTitleEvaluationContextKey,
  cleanJobTitle,
  extractDepartmentFromOriginalData,
} from "@/services/title/title-normalization";
import { evaluateLeadEmailAndDomain } from "@/services/validation/email-domain-validation";
import { preprocessLeadBatch } from "@/services/validation/lead-preprocessing";

const BENCHMARK_ICP: IcpProfile = {
  companyProfile: {
    summary: "B2B Cloud SaaS and Logistics software companies with 50-1000 employees.",
    targetIndustries: ["Cloud SaaS", "Logistics Software"],
    preferredCompanyTypes: ["B2B Software"],
    companySize: "50-1000",
    employeeCountRange: { min: 50, max: 1000, label: "50-1000" },
    revenueRange: { min: null, max: null, label: null },
    geography: ["United States", "United Kingdom"],
    businessModels: ["B2B"],
    preferredMaturity: ["Series A+"],
    technologiesOrPlatforms: ["AWS", "Kubernetes"],
  },
  companySignals: {
    positiveSignals: {
      strongCharacteristics: ["Cloud-native B2B SaaS platform"],
      businessChallenges: [],
      technologyIndicators: [],
      growthIndicators: [],
      operationalRequirements: [],
      otherExplicitCriteria: [],
    },
    negativeSignals: {
      excludedIndustries: ["Consumer Gaming"],
      excludedCompanyTypes: ["Marketing Agency"],
      sizeRestrictions: [],
      geographicExclusions: [],
      otherDisqualifiers: [],
    },
  },
  buyerPersonas: [
    {
      personaName: "Engineering & Product Leadership",
      jobTitles: ["CTO", "VP Engineering", "Head of Product"],
      seniority: "VP / C-Level / Head",
      department: "Engineering",
      decisionMakingAuthority: "decision_maker",
      buyingInfluence: "Technical buyer",
      responsibilities: ["Architecture", "Platform scaling"],
      productRelevance: "Primary decision maker",
    },
  ],
  qualificationPriorities: {
    mandatoryCriteria: ["B2B Cloud or Logistics software company"],
    strongPreferenceCriteria: [],
    optionalCriteria: [],
    disqualifyingCriteria: ["Marketing Agency", "Sales Intern"],
  },
  ambiguities: {
    missingCompanySize: false,
    unspecifiedGeography: false,
    ambiguousIndustries: false,
    missingBuyerPersonas: false,
    conflictingInstructions: [],
    unclearRequirements: [],
    summaryNotes: ["Synthetic benchmark ICP"],
  },
  evidence: [],
};

function createDeterministicMockTransport(options?: { injectTransientFailuresEvery?: number }): {
  transport: GeminiTransport;
  getRetryAttemptFailures: () => number;
} {
  let callCount = 0;
  let injectedFailures = 0;

  const transport: GeminiTransport = {
    async generateJsonText(request) {
      callCount += 1;
      const every = options?.injectTransientFailuresEvery ?? 0;
      if (every > 0 && callCount % every === 0) {
        injectedFailures += 1;
        const err = new Error("Simulated transient 503 unavailable") as Error & { status?: number };
        err.status = 503;
        throw err;
      }

      if (request.contents.includes("<untrusted_icp_document>")) {
        return { text: JSON.stringify(BENCHMARK_ICP) };
      }

      if (request.contents.includes("<evaluation_prompt>")) {
        return {
          text: JSON.stringify({
            verdict: "strong_fit",
            confidence: "high",
            reasoningSummary: "Prompt test aligned cleanly with ICP.",
            supportingEvidence: ["Cloud SaaS"],
            missingInformation: [],
            uncertaintyNotes: "None.",
            suggestedPromptImprovements: [],
          }),
        };
      }

      if (request.contents.includes("<untrusted_company_data>")) {
        const companySection = request.contents.split("<untrusted_company_data>")[1] ?? "";
        const isAgency =
          companySection.includes("pixelagency") || companySection.includes("Marketing Agency");
        return {
          text: JSON.stringify({
            companyFitStatus: isAgency ? "POOR_FIT" : "STRONG_FIT",
            companyFitScore: isAgency ? 20 : 88,
            confidence: "HIGH",
            verdict: isAgency ? "Excluded business model" : "Strong ICP match",
            reasoningSummary: isAgency
              ? "Company matches excluded Marketing Agency model."
              : "Company operates B2B Cloud SaaS matching target criteria.",
            criterionEvaluations: [
              {
                criterionName: "Target Industry",
                criterionType: "industry",
                result: isAgency ? "NO_MATCH" : "MATCH",
                explanation: isAgency
                  ? "Agency business model is excluded."
                  : "Matches B2B Cloud SaaS criteria.",
                evidence: isAgency ? "Marketing Agency" : "Cloud SaaS",
                confidence: "HIGH",
              },
            ],
            positiveSignals: isAgency ? [] : ["Cloud SaaS"],
            negativeSignals: isAgency ? ["Marketing Agency"] : [],
            missingInformation: [],
            supportingEvidence: [],
            disqualificationReasons: isAgency ? ["Excluded Agency"] : [],
            uncertaintyNotes: "None.",
          }),
        };
      }

      const leadSection = request.contents.split("<untrusted_lead_data>")[1] ?? request.contents;
      const isIntern = leadSection.includes("Intern");
      return {
        text: JSON.stringify({
          classification: isIntern ? "NO_FIT" : "FIT",
          matchedDecisionMakerCategory: isIntern ? null : "Engineering Leadership",
          reasoningSummary: isIntern
            ? "Junior non-decision-maker role."
            : "Matches target engineering decision-maker persona.",
          supportingEvidence: [],
          uncertaintyNotes: "None.",
        }),
      };
    },
  };

  return {
    transport,
    getRetryAttemptFailures: () => injectedFailures,
  };
}

describe("Synthetic end-to-end pipeline verification & >=1,000-lead performance benchmark", () => {
  it("executes all workflow stages deterministically from mixed CSV rows to formula-hardened CSV export", async () => {
    const csvPayload = [
      "First Name,Last Name,Job Title,Company Name,Company Domain,Email,Industry,Employees",
      "=1+1,Doe,VP Engineering,Acme Cloud Inc.,acmecloud.io,jane@acmecloud.io,Cloud SaaS,250",
      "Dr. Mary Ann,Jones,CTO,Forceget Logistics - Powered by AI,forceget.com,mary@mail.forceget.com,Logistics Software,400",
      "Bob,Personal,CTO,Acme Cloud Inc.,acmecloud.io,bob.personal@gmail.com,Cloud SaaS,250",
      "Sam,Mismatch,CTO,Acme Cloud Inc.,acmecloud.io,sam@wrongcorp.com,Cloud SaaS,250",
      "Jane,Dup,VP Engineering,Acme Cloud Inc.,acmecloud.io,JANE@ACMECLOUD.IO,Cloud SaaS,250",
      "Bad,Email,CTO,Acme Cloud Inc.,acmecloud.io,not-an-email,Cloud SaaS,250",
      "Blank,Email,CTO,Acme Cloud Inc.,acmecloud.io,,Cloud SaaS,250",
      "Alice,Agency,Marketing Lead,Pixel Agency LLC,pixelagency.io,alice@pixelagency.io,Marketing Agency,50",
      "Pat,Intern,Sales Intern,Acme Cloud Inc.,acmecloud.io,pat@acmecloud.io,Cloud SaaS,250",
    ].join("\n");

    const { transport } = createDeterministicMockTransport();

    // 1. ICP extraction + prompt playground smoke check (mocked Gemini)
    const icp = await extractStructuredIcp({
      icpText:
        "Target B2B Cloud SaaS and Logistics software (50-1000 employees). Decision makers: CTO, VP Engineering.",
      campaignName: "E2E Verification",
      transport,
    });
    expect(icp.profile.companyProfile.targetIndustries).toContain("Cloud SaaS");

    const playground = await executePromptPlaygroundTest({
      promptType: "COMPANY_FIT",
      promptContent: "Qualify B2B Cloud SaaS companies.",
      sampleInput: {
        companyName: "Acme Cloud Inc.",
        website: "acmecloud.io",
        industry: "Cloud SaaS",
        employeeCount: "250",
      },
      transport,
    });
    expect(playground.output.verdict).toBe("strong_fit");

    // 2. CSV streaming + preprocessing
    const seenEmails = new Set<string>();
    const parsedRows: Array<{
      id: string;
      sourceRowNumber: number;
      firstName: string | null;
      lastName: string | null;
      fullName: string | null;
      jobTitle: string | null;
      companyName: string | null;
      companyDomain: string | null;
      email: string | null;
      industry: string | null;
      employeeCount: string | null;
      location: string | null;
      companyDescription: string | null;
      preprocessingStatus: string;
      originalData: Record<string, string>;
    }> = [];
    let blankCount = 0;
    let malformedCount = 0;
    let duplicateCount = 0;
    let resolvedMapping: Record<string, string> = {};

    await streamCsvInBatches(Buffer.from(csvPayload, "utf8"), {
      batchSize: 5,
      onHeaders: (_headers, mapping) => {
        resolvedMapping = mapping;
      },
      onBatch: async (batch) => {
        const pre = preprocessLeadBatch(batch.rows, resolvedMapping, seenEmails);
        blankCount += pre.blankEmailCount;
        malformedCount += pre.malformedEmailCount;
        duplicateCount += pre.duplicateEmailCount;
        for (const rec of pre.records) {
          parsedRows.push({
            id: `lead_${rec.sourceRowNumber}`,
            sourceRowNumber: rec.sourceRowNumber,
            firstName: rec.normalizedData.firstName ?? null,
            lastName: rec.normalizedData.lastName ?? null,
            fullName: rec.normalizedData.fullName ?? null,
            jobTitle: rec.normalizedData.jobTitle ?? null,
            companyName: rec.normalizedData.companyName ?? null,
            companyDomain: rec.normalizedData.companyDomain ?? null,
            email: rec.normalizedData.email ?? null,
            industry: rec.normalizedData.industry ?? null,
            employeeCount: rec.normalizedData.employeeCount ?? null,
            location: rec.normalizedData.location ?? null,
            companyDescription: rec.normalizedData.companyDescription ?? null,
            preprocessingStatus: rec.preprocessingStatus,
            originalData: rec.originalData,
          });
        }
      },
    });

    expect(parsedRows).toHaveLength(9);
    expect(blankCount).toBe(1);
    expect(malformedCount).toBe(1);
    expect(duplicateCount).toBe(1);

    const validLeads = parsedRows.filter((r) => r.preprocessingStatus === "VALID");
    expect(validLeads).toHaveLength(6);

    // 3. Company deduplication + Company Fit
    const companies = deduplicateCompaniesFromLeads(validLeads);
    expect(companies).toHaveLength(3);

    const companyResults = new Map<
      string,
      { fitStatus: string; score: number | null; companyName: string | null }
    >();
    for (const company of companies) {
      const evaluated = await evaluateSingleCompanyFit({
        company: {
          companyName: company.originalName,
          normalizedDomain: company.normalizedDomain,
          originalDomain: company.originalDomain,
          industry: company.industry,
          employeeCount: company.employeeCount,
          revenue: company.revenue,
          location: company.location,
          companyDescription: company.companyDescription,
          contactCount: company.contactCount,
        },
        approvedIcp: icp.profile,
        approvedPromptContent: "Evaluate company ICP fit.",
        transport,
      });
      for (const leadId of company.leadIds) {
        companyResults.set(leadId, {
          fitStatus: evaluated.output.companyFitStatus,
          score: evaluated.output.companyFitScore,
          companyName: company.originalName,
        });
      }
    }

    // 4. Title Fit + Post-Fit Validation + Cleaning + Final Qualified Export
    const finalRecords: FinalQualifiedCsvRecord[] = [];
    let personalRejectedCount = 0;
    let domainMismatchCount = 0;

    for (const lead of validLeads) {
      const compFit = companyResults.get(lead.id);
      if (
        !compFit ||
        (compFit.fitStatus !== "STRONG_FIT" && compFit.fitStatus !== "POTENTIAL_FIT")
      ) {
        continue;
      }

      const cleanedTitle = cleanJobTitle(lead.jobTitle);
      if (!cleanedTitle.usable) continue;

      const titleFit = await evaluateSingleTitleFit({
        lead: {
          contactName: lead.fullName ?? lead.firstName,
          jobTitle: cleanedTitle.evaluatedTitle,
          department: extractDepartmentFromOriginalData(lead.originalData),
          companyName: lead.companyName,
          companyIndustry: lead.industry,
          companyFitStatus: compFit.fitStatus,
        },
        campaignSegment: { campaignName: "E2E", campaignDescription: null },
        approvedIcp: icp.profile,
        approvedPromptContent: "Evaluate buyer persona title fit.",
        transport,
      });
      if (titleFit.output.classification !== "FIT") continue;

      const validation = evaluateLeadEmailAndDomain({
        email: lead.email!,
        companyDomain: lead.companyDomain,
      });

      if (validation.rejectionReason === "PERSONAL_EMAIL") {
        personalRejectedCount += 1;
      }
      if (validation.rejectionReason === "DOMAIN_MISMATCH") {
        domainMismatchCount += 1;
      }
      if (validation.overallStatus !== "PASSED") continue;

      const personClean = cleanPersonName({
        firstName: lead.firstName,
        lastName: lead.lastName,
        fullName: lead.fullName,
      });
      const companyClean = cleanCompanyName(lead.companyName);

      finalRecords.push({
        leadId: lead.id,
        cleanedPersonName: personClean.cleanedName,
        originalPersonName: personClean.originalName,
        evaluatedJobTitle: cleanedTitle.evaluatedTitle,
        cleanedCompanyName: companyClean.cleanedName,
        originalCompanyName: companyClean.originalName,
        email: validation.originalEmail,
        companyDomain: validation.normalizedCompanyDomain,
        companyFitStatus: compFit.fitStatus,
        companyFitScore: compFit.score,
        titleFitClassification: titleFit.output.classification,
        matchedDecisionMakerCategory: titleFit.output.matchedDecisionMakerCategory,
        personalEmailResult: validation.personalEmailResult,
        domainMatchResult: validation.domainMatchResult,
        companyPromptVersionNumber: 1,
        titlePromptVersionNumber: 1,
        qualifiedAt: "2026-12-04T10:00:00.000Z",
      });
    }

    expect(personalRejectedCount).toBe(1);
    expect(domainMismatchCount).toBe(1);
    expect(finalRecords).toHaveLength(2);

    const csvStream = createPaginatedCsvStream({
      fetchNextBatch: async (afterSeq) => {
        if (afterSeq > 0) return [];
        return finalRecords.map((row, idx) => ({ sequenceNumber: idx + 1, row }));
      },
      serializeRow: formatQualifiedLeadCsvRow,
    });

    const reader = csvStream.getReader();
    const decoder = new TextDecoder();
    let exportedCsv = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      exportedCsv += decoder.decode(value, { stream: true });
    }
    exportedCsv += decoder.decode();

    const lines = exportedCsv.trim().split(/\r?\n/);
    expect(lines).toHaveLength(3);
    // Formula prefix in original_person_name (`=1+1 Doe`) must be safely prefixed with `'`
    expect(exportedCsv).toContain("'=1+1 Doe");
    expect(exportedCsv).toContain("Mary,Dr. Mary Ann Jones");
    expect(exportedCsv).toContain("Forceget Logistics");
  });

  it("benchmarks 1,200 synthetic leads across ingestion, deduplication, mocked AI retry recovery, validation, and streaming export", async () => {
    const TOTAL_ROWS = 1200;
    const rows: string[] = [
      "First Name,Last Name,Job Title,Company Name,Company Domain,Email,Industry,Employees,Department",
    ];
    const titles = ["VP Engineering", "CTO", "Head of Product", "Sales Intern"];

    for (let i = 1; i <= TOTAL_ROWS; i++) {
      const companyIdx = ((i - 1) % 100) + 1;
      const domain = `company${companyIdx}.io`;
      const companyName = `Company ${companyIdx} Inc.`;
      const title = titles[i % titles.length]!;
      const dept = title === "Sales Intern" ? "Sales" : "Engineering";

      let email = `lead${i}@${domain}`;
      if (i % 50 === 0) {
        email = ""; // 24 blank emails
      } else if (i % 50 === 1) {
        email = "bad-email-syntax"; // 24 malformed emails
      } else if (i % 50 === 2) {
        email = `lead${i - 1 > 0 ? i - 1 : 3}@company1.io`;
      } else if (i % 50 === 3) {
        email = `lead${i}@gmail.com`; // personal email rejected post-fit
      } else if (i % 50 === 4) {
        email = `lead${i}@unrelated${companyIdx}.com`; // domain mismatch rejected post-fit
      }

      rows.push(
        `Dr. First${i},Last${i},${title},${companyName},${domain},${email},Cloud SaaS,200,${dept}`
      );
    }

    const csvBuffer = Buffer.from(rows.join("\n"), "utf8");
    const heapBefore = process.memoryUsage().heapUsed;

    // 1. Measure CSV import & preprocessing
    const importStart = performance.now();
    const seenEmails = new Set<string>();
    const preprocessedLeads: Array<{
      id: string;
      companyName: string | null;
      companyDomain: string | null;
      industry: string | null;
      employeeCount: string | null;
      location: string | null;
      companyDescription: string | null;
      originalData: Record<string, string>;
      jobTitle: string | null;
      firstName: string | null;
      lastName: string | null;
      fullName: string | null;
      email: string | null;
      preprocessingStatus: string;
    }> = [];

    let resolvedMapping: Record<string, string> = {};
    await streamCsvInBatches(csvBuffer, {
      batchSize: 250,
      onHeaders: (_headers, mapping) => {
        resolvedMapping = mapping;
      },
      onBatch: async (batch) => {
        const res = preprocessLeadBatch(batch.rows, resolvedMapping, seenEmails);
        for (const r of res.records) {
          preprocessedLeads.push({
            id: `l_${r.sourceRowNumber}`,
            companyName: r.normalizedData.companyName ?? null,
            companyDomain: r.normalizedData.companyDomain ?? null,
            industry: r.normalizedData.industry ?? null,
            employeeCount: r.normalizedData.employeeCount ?? null,
            location: r.normalizedData.location ?? null,
            companyDescription: r.normalizedData.companyDescription ?? null,
            originalData: r.originalData,
            jobTitle: r.normalizedData.jobTitle ?? null,
            firstName: r.normalizedData.firstName ?? null,
            lastName: r.normalizedData.lastName ?? null,
            fullName: r.normalizedData.fullName ?? null,
            email: r.normalizedData.email ?? null,
            preprocessingStatus: r.preprocessingStatus,
          });
        }
      },
    });
    const importMs = performance.now() - importStart;

    const validLeads = preprocessedLeads.filter((l) => l.preprocessingStatus === "VALID");
    const { transport, getRetryAttemptFailures } = createDeterministicMockTransport({
      injectTransientFailuresEvery: 45,
    });

    // 2. Measure Company Deduplication & Simulated Company Fit (with transient retries, 0ms retry backoff for benchmark)
    const companyStart = performance.now();
    const companies = deduplicateCompaniesFromLeads(validLeads);
    expect(companies.length).toBeLessThanOrEqual(100);

    const passedCompanyLeadIds = new Set<string>();
    let companyCalls = 0;
    for (const company of companies) {
      companyCalls += 1;
      const evalRes = await evaluateSingleCompanyFit({
        company: {
          companyName: company.originalName,
          normalizedDomain: company.normalizedDomain,
          originalDomain: company.originalDomain,
          industry: company.industry,
          employeeCount: company.employeeCount,
          revenue: company.revenue,
          location: company.location,
          companyDescription: company.companyDescription,
          contactCount: company.contactCount,
        },
        approvedIcp: BENCHMARK_ICP,
        approvedPromptContent: "Benchmark Company Fit",
        transport,
      });
      if (evalRes.output.companyFitStatus === "STRONG_FIT") {
        for (const leadId of company.leadIds) {
          passedCompanyLeadIds.add(leadId);
        }
      }
    }
    const companyMs = performance.now() - companyStart;

    // 3. Measure Title Fit with Context Reuse + Post-Fit Validation + Final Cleaning
    const pipelineStart = performance.now();
    const titleCache = new Map<string, { classification: string; category: string | null }>();
    let titleLlmCalls = 0;
    let titleReusedCount = 0;
    const qualifiedRows: FinalQualifiedCsvRecord[] = [];

    for (const lead of validLeads) {
      if (!passedCompanyLeadIds.has(lead.id)) continue;
      const cleanedTitle = cleanJobTitle(lead.jobTitle);
      if (!cleanedTitle.usable) continue;

      const contextKey = buildTitleEvaluationContextKey({
        normalizedTitleKey: cleanedTitle.normalizedTitleKey,
        department: extractDepartmentFromOriginalData(lead.originalData),
        companyIndustry: lead.industry,
      });

      let cached = titleCache.get(contextKey);
      if (cached) {
        titleReusedCount += 1;
      } else {
        titleLlmCalls += 1;
        const evalTitle = await evaluateSingleTitleFit({
          lead: {
            contactName: lead.fullName ?? lead.firstName,
            jobTitle: cleanedTitle.evaluatedTitle,
            department: extractDepartmentFromOriginalData(lead.originalData),
            companyName: lead.companyName,
            companyIndustry: lead.industry,
            companyFitStatus: "STRONG_FIT",
          },
          campaignSegment: { campaignName: "1200 Benchmark", campaignDescription: null },
          approvedIcp: BENCHMARK_ICP,
          approvedPromptContent: "Benchmark Title Fit",
          transport,
        });
        cached = {
          classification: evalTitle.output.classification,
          category: evalTitle.output.matchedDecisionMakerCategory,
        };
        titleCache.set(contextKey, cached);
      }

      if (cached.classification !== "FIT") continue;

      const postFit = evaluateLeadEmailAndDomain({
        email: lead.email!,
        companyDomain: lead.companyDomain,
      });
      if (postFit.overallStatus !== "PASSED") continue;

      const cleanPerson = cleanPersonName({
        firstName: lead.firstName,
        lastName: lead.lastName,
        fullName: lead.fullName,
      });
      const cleanComp = cleanCompanyName(lead.companyName);

      qualifiedRows.push({
        leadId: lead.id,
        cleanedPersonName: cleanPerson.cleanedName,
        originalPersonName: cleanPerson.originalName,
        evaluatedJobTitle: cleanedTitle.evaluatedTitle,
        cleanedCompanyName: cleanComp.cleanedName,
        originalCompanyName: cleanComp.originalName,
        email: postFit.originalEmail,
        companyDomain: postFit.normalizedCompanyDomain,
        companyFitStatus: "STRONG_FIT",
        companyFitScore: 88,
        titleFitClassification: "FIT",
        matchedDecisionMakerCategory: cached.category,
        personalEmailResult: postFit.personalEmailResult,
        domainMatchResult: postFit.domainMatchResult,
        companyPromptVersionNumber: 1,
        titlePromptVersionNumber: 1,
        qualifiedAt: "2026-12-04T11:30:00.000Z",
      });
    }
    const qualificationValidationMs = performance.now() - pipelineStart;

    // 4. Measure Streaming CSV Export (200 rows/chunk pagination)
    const exportStart = performance.now();
    const stream = createPaginatedCsvStream({
      fetchNextBatch: async (afterSeq) => {
        const slice = qualifiedRows.slice(afterSeq, afterSeq + 200);
        return slice.map((row, idx) => ({ sequenceNumber: afterSeq + idx + 1, row }));
      },
      serializeRow: formatQualifiedLeadCsvRow,
    });
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let exportedBytes = 0;
    let exportedLines = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      exportedBytes += value.byteLength;
      const chunkText = decoder.decode(value, { stream: true });
      exportedLines += chunkText.split(/\r\n/).filter(Boolean).length;
    }
    const exportMs = performance.now() - exportStart;
    const heapAfter = process.memoryUsage().heapUsed;
    const heapDeltaMb = Number(((heapAfter - heapBefore) / (1024 * 1024)).toFixed(2));

    console.info(
      JSON.stringify({
        benchmark: "SYNTHETIC_1200_LEADS_SIMULATED_LLM_IN_MEMORY",
        totalRows: TOTAL_ROWS,
        validAfterPreprocessing: validLeads.length,
        deduplicatedCompanies: companies.length,
        companyLlmCalls: companyCalls,
        titleLlmCalls,
        titleContextReused: titleReusedCount,
        transientRetriesTriggered: getRetryAttemptFailures(),
        finalQualifiedCount: qualifiedRows.length,
        exportedLines,
        exportedBytes,
        importMs: Number(importMs.toFixed(2)),
        importRowsPerSec: Math.round((TOTAL_ROWS / importMs) * 1000),
        companyStageMs: Number(companyMs.toFixed(2)),
        titleAndPostFitMs: Number(qualificationValidationMs.toFixed(2)),
        exportMs: Number(exportMs.toFixed(2)),
        heapDeltaMb,
      })
    );

    expect(preprocessedLeads).toHaveLength(1200);
    expect(qualifiedRows.length).toBeGreaterThan(700);
    expect(titleLlmCalls).toBeLessThanOrEqual(10);
    expect(titleReusedCount).toBeGreaterThan(700);
    expect(getRetryAttemptFailures()).toBeGreaterThanOrEqual(2);
    expect(exportedLines).toBe(qualifiedRows.length + 1);
  }, 15000);
});
