import {
  getGeminiDiscoveryTimeoutMs,
  getGeminiGenerateTimeoutMs,
} from "../../../core/config.ts";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const MAX_TRANSIENT_RETRIES = 2;
const BASE_BACKOFF_MS = 1_000;

export interface GeminiRawModel {
  name: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

interface GeminiModelsResponse {
  models?: GeminiRawModel[];
  nextPageToken?: string;
  error?: { message?: string; status?: string; code?: number };
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  error?: { message?: string; status?: string; code?: number };
}

export class GeminiApiError extends Error {
  readonly statusCode: number;
  readonly retryable: boolean;

  constructor(message: string, statusCode = 500, retryable = false) {
    super(message);
    this.name = "GeminiApiError";
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

function mapHttpError(status: number, apiMessage?: string): GeminiApiError {
  const detail = apiMessage?.trim();
  const lower = detail?.toLowerCase() ?? "";

  if (status === 400 && lower.includes("api key")) {
    return new GeminiApiError("Invalid Gemini API key.", 401, false);
  }
  if (status === 401 || status === 403) {
    return new GeminiApiError(
      detail || "Gemini API key is invalid or lacks permission.",
      status,
      false,
    );
  }
  if (status === 404) {
    return new GeminiApiError(
      detail || "Selected Gemini model ID was not found or is unavailable.",
      404,
      false,
    );
  }
  if (status === 429) {
    return new GeminiApiError(
      detail || "Gemini API rate limit or quota exceeded.",
      429,
      false,
    );
  }
  if (status === 503 || lower.includes("overloaded") || lower.includes("unavailable")) {
    return new GeminiApiError(
      detail || "Gemini servers are temporarily overloaded. Please try again.",
      503,
      true,
    );
  }
  if (status >= 500) {
    return new GeminiApiError(
      detail || `Gemini backend service error (HTTP ${status}).`,
      status,
      true,
    );
  }
  return new GeminiApiError(
    detail || `Gemini API request failed (HTTP ${status}).`,
    status,
    false,
  );
}

function mapCaughtError(
  err: unknown,
  context: "discovery" | "generation",
  modelId?: string,
): GeminiApiError {
  if (err instanceof GeminiApiError) return err;

  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    const label =
      context === "generation" && modelId
        ? `Gemini request timed out (${modelId}).`
        : "Timed out connecting to Gemini API.";
    return new GeminiApiError(label, 504, true);
  }

  const causeCode =
    err instanceof Error &&
    typeof err.cause === "object" &&
    err.cause !== null &&
    "code" in err.cause
      ? String((err.cause as { code?: unknown }).code)
      : undefined;

  const networkDetail = causeCode ? ` (${causeCode})` : "";
  return new GeminiApiError(
    `Network connection failure while contacting Gemini API${networkDetail}. Check your internet connection.`,
    503,
    true,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTransientRetry<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: GeminiApiError | null = null;

  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
    try {
      return await operation();
    } catch (err) {
      const mapped =
        err instanceof GeminiApiError
          ? err
          : new GeminiApiError("Unexpected Gemini error.", 500, false);

      lastError = mapped;
      if (!mapped.retryable || attempt === MAX_TRANSIENT_RETRIES) {
        throw mapped;
      }

      const backoffMs = BASE_BACKOFF_MS * Math.pow(2, attempt);
      await sleep(backoffMs);
    }
  }

  throw lastError ?? new GeminiApiError("Gemini request failed.", 500, false);
}

export async function fetchGeminiModels(
  apiKey: string,
): Promise<GeminiRawModel[]> {
  const timeoutMs = getGeminiDiscoveryTimeoutMs();
  const allModels: GeminiRawModel[] = [];
  let pageToken: string | undefined;

  do {
    const page = await withTransientRetry(async () => {
      try {
        const url = new URL(`${GEMINI_API_BASE}/models`);
        url.searchParams.set("pageSize", "100");
        if (pageToken) {
          url.searchParams.set("pageToken", pageToken);
        }

        const res = await fetch(url.toString(), {
          method: "GET",
          headers: {
            "x-goog-api-key": apiKey,
          },
          signal: AbortSignal.timeout(timeoutMs),
        });

        const data = (await res.json().catch(() => ({}))) as GeminiModelsResponse;
        if (!res.ok) {
          throw mapHttpError(res.status, data.error?.message);
        }
        return data;
      } catch (err) {
        throw mapCaughtError(err, "discovery");
      }
    });

    if (Array.isArray(page.models)) {
      allModels.push(...page.models);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);

  return allModels;
}

export async function generateGeminiContent(
  apiKey: string,
  modelId: string,
  prompt: string,
): Promise<string> {
  const normalizedModel = modelId.startsWith("models/")
    ? modelId
    : `models/${modelId}`;
  const timeoutMs = getGeminiGenerateTimeoutMs();

  return withTransientRetry(async () => {
    try {
      const res = await fetch(
        `${GEMINI_API_BASE}/${normalizedModel}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: prompt }],
              },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );

      const data = (await res.json().catch(() => ({}))) as GeminiGenerateResponse;
      if (!res.ok) {
        throw mapHttpError(res.status, data.error?.message);
      }

      if (data.promptFeedback?.blockReason) {
        throw new GeminiApiError(
          `Request blocked by Gemini safety filter (${data.promptFeedback.blockReason}).`,
          400,
          false,
        );
      }

      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const text = parts
        .map((part) => part.text ?? "")
        .join("")
        .trim();

      if (!text) {
        throw new GeminiApiError(
          "Gemini returned an empty response for this prompt.",
          502,
          false,
        );
      }

      return text;
    } catch (err) {
      throw mapCaughtError(err, "generation", normalizedModel);
    }
  });
}
