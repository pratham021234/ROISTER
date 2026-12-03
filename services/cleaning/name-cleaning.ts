const HONORIFIC_PREFIX_REGEX = /^(?:dr|professor|prof|mr|mrs|ms|miss|sir)(?:\.|\b)\s*/i;

const SYMBOL_OR_EMOJI_REGEX =
  /[\p{Extended_Pictographic}\p{Symbol}\p{Other}\u200D\uFE0F!@#$%^&*()_+=[\]{}|\\/<>?,;:"`~0-9]/gu;

const HEADLINE_SEPARATOR_REGEX = /\s+(?:[-–—|•]|::)\s+.+$/;

const LEGAL_SUFFIX_REGEX =
  /(?:,?\s+(?:pte\.?\s*,?\s*ltd\.?|pty\.?\s*,?\s*ltd\.?|co\.?\s*,?\s*ltd\.?|l\.?l\.?c\.?|l\.?l\.?p\.?|ltd\.?|inc\.?|limited|incorporated|corp\.?|corporation))+\s*$/i;

const PARENTHETICAL_NOISE_PATTERNS = [
  /^(?:us|usa|u\.s\.a?\.|uk|u\.k\.|eu|emea|apac|latam|global|intl|international|canada|ca|australia|india|germany|france|singapore)$/i,
  /^(?:formerly|fka|aka|dba|acquired|hiring|stealth|beta|yc\b|techstars\b|series\s+[a-z0-9]+)/i,
];

export interface CleanedPersonNameResult {
  originalName: string | null;
  cleanedName: string | null;
  prefixRemoved: boolean;
  symbolRemoved: boolean;
  notes: string;
}

export interface CleanedCompanyNameResult {
  originalName: string | null;
  cleanedName: string | null;
  notes: string;
}

/**
 * Cleans a contact person name per assignment rules:
 * - Removes listed prefixes (Dr, Prof, Professor, Mr, Mrs, Ms, Miss, Sir) with optional periods.
 * - Removes emojis and symbols while preserving valid Unicode letters, hyphens, and apostrophes.
 * - If a prefix or symbol is removed and more than one word remains, retains only the first word.
 */
export function cleanPersonName(raw: {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}): CleanedPersonNameResult {
  const combinedRaw =
    raw.fullName?.trim() ||
    [raw.firstName?.trim(), raw.lastName?.trim()].filter(Boolean).join(" ").trim();

  if (!combinedRaw) {
    return {
      originalName: null,
      cleanedName: null,
      prefixRemoved: false,
      symbolRemoved: false,
      notes: "No person name available.",
    };
  }

  let working = combinedRaw.replace(/\s+/g, " ").trim();
  let prefixRemoved = false;
  let symbolRemoved = false;

  // Strip symbols & emojis first (preserving letters, marks, spaces, '-', apostrophes, and '.' temporarily)
  const afterSymbolStrip = working.replace(SYMBOL_OR_EMOJI_REGEX, " ").replace(/\s+/g, " ").trim();
  if (afterSymbolStrip !== working) {
    symbolRemoved = true;
    working = afterSymbolStrip;
  }

  // Strip one or more honorific prefixes at start (e.g. "Dr.", "Prof. Dr.")
  while (true) {
    const match = working.match(HONORIFIC_PREFIX_REGEX);
    if (!match) break;
    prefixRemoved = true;
    working = working.slice(match[0].length).trim();
  }

  // Strip remaining stray periods outside honorific prefixes
  const withoutStrayPeriods = working.replace(/\.+/g, " ").replace(/\s+/g, " ").trim();
  if (withoutStrayPeriods !== working) {
    symbolRemoved = true;
    working = withoutStrayPeriods;
  }

  // Clean isolated boundary hyphens/apostrophes while keeping internal hyphenated/apostrophe names
  const words = working
    .split(/\s+/)
    .map((w) => w.replace(/^[-'’]+|[-'’]+$/g, ""))
    .filter((w) => /[\p{L}\p{M}]/u.test(w));

  if (words.length === 0) {
    return {
      originalName: combinedRaw,
      cleanedName: null,
      prefixRemoved,
      symbolRemoved,
      notes: "Name contained no valid alphabetic tokens after cleaning.",
    };
  }

  const finalWords = (prefixRemoved || symbolRemoved) && words.length > 1 ? [words[0]!] : words;
  const cleanedName = finalWords.join(" ");

  const noteParts: string[] = [];
  if (prefixRemoved) noteParts.push("honorific prefix removed");
  if (symbolRemoved) noteParts.push("symbols/emojis removed");
  if ((prefixRemoved || symbolRemoved) && words.length > 1) {
    noteParts.push("retained first word per assignment rule");
  }

  return {
    originalName: combinedRaw,
    cleanedName,
    prefixRemoved,
    symbolRemoved,
    notes: noteParts.length > 0 ? noteParts.join("; ") : "Preserved clean name.",
  };
}

function stripTrailingLegalSuffixes(input: string): string {
  let current = input.replace(/\s+/g, " ").trim();
  // Remove trailing punctuation left from commas right before/after legal suffixes
  while (true) {
    const next = current.replace(LEGAL_SUFFIX_REGEX, "").replace(/,\s*$/, "").trim();
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

function isAcronymPrefixOf(acronym: string, phrase: string): boolean {
  const letters = acronym.replace(/[^a-zA-Z0-9]/g, "");
  if (!letters || letters.length > 8) return false;
  if (/^[A-Z0-9]{2,6}$/.test(letters)) return true;
  const words = phrase.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && letters.length <= words.length + 2) {
    return true;
  }
  return false;
}

/**
 * Cleans a company name per assignment rules:
 * - Removes trailing descriptive headlines ("Company - Powered by AI").
 * - Applies parenthetical alias resolution ("TFWW, Inc (TForce Worldwide)" -> "TForce Worldwide")
 *   while dropping descriptive tags like "(USA)" or "(Hiring)".
 * - Removes legal suffixes (Ltd, Pte Ltd, Co Ltd, Inc, LLP, LLC, Limited, Incorporated, etc.)
 *   handling commas and periods without removing core meaningful words inside the name.
 */
export function cleanCompanyName(
  rawCompanyName: string | null | undefined
): CleanedCompanyNameResult {
  const original = rawCompanyName?.trim() ?? "";
  if (!original) {
    return {
      originalName: null,
      cleanedName: null,
      notes: "No company name available.",
    };
  }

  const notes: string[] = [];
  let working = original.replace(/\s+/g, " ").trim();

  // 1. Remove trailing descriptive headlines separated by whitespace delimiters
  const afterHeadline = working.replace(HEADLINE_SEPARATOR_REGEX, "").trim();
  if (afterHeadline && afterHeadline !== working) {
    working = afterHeadline;
    notes.push("descriptive headline removed");
  }

  // 2. Inspect trailing parenthetical alias or noise tag
  const parenMatch = working.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch) {
    const outerRaw = parenMatch[1]?.trim() ?? "";
    const innerRaw = parenMatch[2]?.trim() ?? "";
    const outerClean = stripTrailingLegalSuffixes(outerRaw);
    const innerClean = stripTrailingLegalSuffixes(innerRaw);

    const isNoise =
      innerClean.length === 0 ||
      PARENTHETICAL_NOISE_PATTERNS.some((pattern) => pattern.test(innerClean));

    if (!isNoise && outerClean.length > 0 && isAcronymPrefixOf(outerClean, innerClean)) {
      working = innerClean;
      notes.push("resolved parenthetical brand alias");
    } else if (outerClean.length > 0) {
      working = outerClean;
      notes.push("removed trailing parenthetical descriptor");
    }
  }

  // 3. Remove trailing legal suffixes (preserving meaningful words at start/middle)
  const afterSuffixes = stripTrailingLegalSuffixes(working);
  if (afterSuffixes !== working && afterSuffixes.length > 0) {
    working = afterSuffixes;
    notes.push("legal suffix removed");
  }

  return {
    originalName: original,
    cleanedName: working.length > 0 ? working : original,
    notes: notes.length > 0 ? notes.join("; ") : "Preserved clean company name.",
  };
}
