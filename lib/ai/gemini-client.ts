import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { AI_DEFAULTS } from "@/lib/config";
import { getServerEnv } from "@/lib/env";

export type GeminiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_TIMEOUT"
  | "AI_RATE_LIMITED"
  | "AI_QUOTA_EXHAUSTED"
  | "AI_PROVIDER_ERROR"
  | "AI_INVALID_RESPONSE"
  | "AI_SCHEMA_VALIDATION_FAILED";

export class GeminiServiceError extends Error {
  public readonly code: GeminiErrorCode;
  public readonly retryable: boolean;

  constructor(code: GeminiErrorCode, message: string, retryable = false) {
    super(message);
    this.name = "GeminiServiceError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface GeminiTransportRequest {
  model: string;
  systemInstruction: string;
  contents: string;
  responseJsonSchema: unknown;
  temperature: number;
  abortSignal: AbortSignal;
}

export interface GeminiTransport {
  generateJsonText(request: GeminiTransportRequest): Promise<{ text: string }>;
}

export interface StructuredGeminiOptions<T extends z.ZodTypeAny> {
  systemInstruction: string;
  contents: string;
  schema: T;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  model?: string;
  transport?: GeminiTransport;
}

export interface StructuredGeminiResult<T> {
  data: T;
  rawText: string;
  model: string;
  attempts: number;
}

function createSdkTransport(apiKey: string): GeminiTransport {
  const ai = new GoogleGenAI({ apiKey });

  return {
    async generateJsonText(request) {
      const response = await ai.models.generateContent({
        model: request.model,
        contents: request.contents,
        config: {
          systemInstruction: request.systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: request.responseJsonSchema,
          temperature: request.temperature,
          abortSignal: request.abortSignal,
        },
      });

      const text = typeof response.text === "string" ? response.text : "";
      return { text };
    },
  };
}

function classifyProviderError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) {
    return err;
  }

  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  if (err instanceof Error && (err.name === "AbortError" || lower.includes("timeout"))) {
    return new GeminiServiceError(
      "AI_TIMEOUT",
      "The AI request timed out before returning a response.",
      true
    );
  }

  if (
    lower.includes("quota") ||
    lower.includes("billing") ||
    lower.includes("insufficient") ||
    (status === 429 && lower.includes("exceeded your current quota"))
  ) {
    return new GeminiServiceError(
      "AI_QUOTA_EXHAUSTED",
      "Gemini API quota has been exhausted. Check plan limits or billing settings.",
      false
    );
  }

  if (status === 429 || lower.includes("rate limit") || lower.includes("too many requests")) {
    return new GeminiServiceError(
      "AI_RATE_LIMITED",
      "Gemini API rate limit reached. Please retry shortly.",
      true
    );
  }

  if (status === 401 || status === 403 || lower.includes("api key")) {
    return new GeminiServiceError(
      "AI_PROVIDER_ERROR",
      "Gemini API authentication failed. Verify GEMINI_API_KEY configuration.",
      false
    );
  }

  const isTransientServer =
    (status !== undefined && status >= 500 && status < 600) ||
    lower.includes("unavailable") ||
    lower.includes("econnreset") ||
    lower.includes("network");

  return new GeminiServiceError(
    "AI_PROVIDER_ERROR",
    "Gemini provider failed to complete the request.",
    isTransientServer
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Strips optional markdown JSON fences if a model wraps JSON despite responseMimeType.
 */
function parseJsonPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new GeminiServiceError("AI_INVALID_RESPONSE", "AI returned an empty response.");
  }

  const unfenced = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    return JSON.parse(unfenced);
  } catch {
    throw new GeminiServiceError(
      "AI_INVALID_RESPONSE",
      "AI response could not be parsed as valid JSON."
    );
  }
}

/**
 * Executes a structured Gemini JSON request on the server with timeout control,
 * bounded exponential-backoff retries on transient errors, and strict Zod validation.
 */
export async function generateStructuredGeminiJson<T extends z.ZodTypeAny>(
  options: StructuredGeminiOptions<T>
): Promise<StructuredGeminiResult<z.infer<T>>> {
  if (typeof window !== "undefined") {
    throw new Error("generateStructuredGeminiJson must only run on the server.");
  }

  const env = getServerEnv();
  const model = options.model ?? env.GEMINI_MODEL;

  let transport = options.transport;
  if (!transport) {
    if (!env.GEMINI_API_KEY) {
      throw new GeminiServiceError(
        "AI_NOT_CONFIGURED",
        "GEMINI_API_KEY is not configured on the server."
      );
    }
    transport = createSdkTransport(env.GEMINI_API_KEY);
  }

  const timeoutMs = options.timeoutMs ?? AI_DEFAULTS.timeoutMs;
  const maxRetries = options.maxRetries ?? AI_DEFAULTS.maxRetries;
  const baseDelayMs = options.retryBaseDelayMs ?? AI_DEFAULTS.retryBaseDelayMs;
  const responseJsonSchema = z.toJSONSchema(options.schema);

  let lastError: GeminiServiceError | null = null;

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new GeminiServiceError("AI_TIMEOUT", "AI request timed out.", true));
    }, timeoutMs);

    try {
      const result = await transport.generateJsonText({
        model,
        systemInstruction: options.systemInstruction,
        contents: options.contents,
        responseJsonSchema,
        temperature: options.temperature ?? 0.2,
        abortSignal: controller.signal,
      });

      clearTimeout(timer);

      const parsedJson = parseJsonPayload(result.text);
      const validated = options.schema.safeParse(parsedJson);

      if (!validated.success) {
        const firstIssue = validated.error.issues[0];
        const pathLabel = firstIssue ? firstIssue.path.join(".") || "root" : "unknown";
        throw new GeminiServiceError(
          "AI_SCHEMA_VALIDATION_FAILED",
          `AI output failed schema validation at "${pathLabel}": ${firstIssue?.message ?? "invalid format"}.`
        );
      }

      return {
        data: validated.data,
        rawText: result.text,
        model,
        attempts: attempt,
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      const classified = classifyProviderError(err);
      lastError = classified;

      const canRetry = classified.retryable && attempt <= maxRetries;
      if (!canRetry) {
        console.error(
          `[Gemini] Request failed (code=${classified.code}, attempt=${attempt}/${maxRetries + 1})`
        );
        throw classified;
      }

      const backoffMs = baseDelayMs * Math.pow(2, attempt - 1);
      await sleep(backoffMs);
    }
  }

  throw (
    lastError ?? new GeminiServiceError("AI_PROVIDER_ERROR", "AI request failed after retries.")
  );
}
