/**
 * Service layer contracts for roister.
 * Each module isolates external I/O, parsing, validation, and AI qualification
 * behind typed interfaces independent of Next.js UI components.
 */

export interface CsvStreamOptions {
  chunkSize?: number;
}

export interface PdfExtractionResult {
  text: string;
  pageCount: number;
}

export interface QualificationPromptPair {
  companyFitPrompt: string;
  titleFitPrompt: string;
}

export interface EmailValidationResult {
  normalizedEmail: string | null;
  syntaxValid: boolean;
  domainMatchesCompany: boolean;
}

export interface CleanedIdentity {
  firstName: string;
  lastName: string;
  fullName: string;
  companyName: string;
}
