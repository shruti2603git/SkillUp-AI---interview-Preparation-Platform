// Server-only Gemini model allocation, quota-aware fallback execution,
// and lightweight in-memory request tracking.
// Never exposes GEMINI_API_KEY or stores sensitive resume/transcript content.

export const GEMINI_INTERACTIONS_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/interactions";

export const DEFAULT_HIGH_REASONING_MODEL = "gemini-3.8-flash";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.6-flash";
export const DEFAULT_FAST_MODEL = "gemini-3.5-flash-lite";

export const MAX_MODEL_ATTEMPTS = 3;
const MAX_USAGE_LOG_ENTRIES = 100;
const MAX_INLINE_RETRY_AFTER_MS = 2000;

// In-memory usage tracking (process-scoped; never stores secrets, resumes, or transcripts)
const usageEvents = [];
const usageCountsByFeature = new Map();
const usageCountsByModel = new Map();

/**
 * Redacts an API key from any log or error string.
 */
export function redactApiKey(text, apiKey) {
  if (typeof text !== "string" || !text) return "";
  if (typeof apiKey === "string" && apiKey.trim()) {
    return text.replaceAll(apiKey.trim(), "[redacted]");
  }
  return text;
}

/**
 * Resolves the configured Gemini model IDs from environment variables.
 * Supports GEMINI_HIGH_REASONING_MODEL, GEMINI_FAST_MODEL, and GEMINI_FALLBACK_MODEL.
 */
export function getConfiguredModels() {
  const legacyModel = (process.env.GEMINI_MODEL || "").trim();
  const validLegacyModel =
    legacyModel && legacyModel !== "gemini-3.5-flash" ? legacyModel : "";

  const highReasoning =
    (process.env.GEMINI_HIGH_REASONING_MODEL || "").trim() ||
    validLegacyModel ||
    DEFAULT_HIGH_REASONING_MODEL;

  const fallback =
    (process.env.GEMINI_FALLBACK_MODEL || "").trim() || DEFAULT_FALLBACK_MODEL;

  const fast =
    (process.env.GEMINI_FAST_MODEL || "").trim() || DEFAULT_FAST_MODEL;

  return {
    highReasoning,
    fallback,
    fast,
  };
}

/**
 * Returns the ordered, deduplicated list of models (primary + compatible fallbacks)
 * for a given application feature:
 * - "resume_analysis": gemini-3.8-flash -> gemini-3.6-flash -> gemini-3.5-flash-lite
 * - "interview_evaluate": gemini-3.8-flash -> gemini-3.6-flash -> gemini-3.5-flash-lite
 * - "interview_stt": gemini-3.5-flash-lite (only falls back to fast model if a custom GEMINI_STT_MODEL override was set)
 * - "interview_question": gemini-3.5-flash-lite (only falls back to fast model if a custom override was set)
 * - "interview_turn": gemini-3.5-flash-lite (only falls back to fast model if a custom override was set)
 */
export function getFeatureModelChain(feature) {
  const { highReasoning, fallback, fast } = getConfiguredModels();

  switch (feature) {
    case "resume_analysis":
    case "interview_evaluate": {
      return Array.from(new Set([highReasoning, fallback, fast].filter(Boolean))).slice(
        0,
        MAX_MODEL_ATTEMPTS
      );
    }

    case "interview_stt": {
      const explicitSttOverride = (process.env.GEMINI_STT_MODEL || "").trim();
      const primary = explicitSttOverride || fast;
      const chain =
        primary !== fast ? [primary, fast] : [primary];
      return Array.from(new Set(chain.filter(Boolean))).slice(0, MAX_MODEL_ATTEMPTS);
    }

    case "interview_question":
    case "interview_turn": {
      const explicitFast = (process.env.GEMINI_FAST_MODEL || "").trim();
      const primary = explicitFast || DEFAULT_FAST_MODEL;
      const chain =
        primary !== fast ? [primary, fast] : [primary];
      return Array.from(new Set(chain.filter(Boolean))).slice(0, MAX_MODEL_ATTEMPTS);
    }

    case "probable_questions": {
      const explicitFast = (process.env.GEMINI_FAST_MODEL || "").trim();
      const primary = explicitFast || fast || DEFAULT_FAST_MODEL;
      return Array.from(new Set([primary, fallback].filter(Boolean))).slice(
        0,
        MAX_MODEL_ATTEMPTS
      );
    }

    default:
      return [fast];
  }
}

/**
 * Determines whether an upstream HTTP status code represents a rate-limit, quota,
 * or temporary capacity error where trying the next fallback model is appropriate.
 * Never retries 400 (bad request), 401/403 (auth), 404 (unsupported model), or 500/502.
 */
export function isQuotaOrTransientCapacityStatus(status) {
  return status === 429 || status === 503;
}

/**
 * Parses a standard HTTP Retry-After header value into milliseconds.
 * Returns 0 if absent or invalid.
 */
export function parseRetryAfterMs(retryAfterHeader) {
  if (!retryAfterHeader) return 0;
  const raw = String(retryAfterHeader).trim();
  if (!raw) return 0;

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const parsedDate = Date.parse(raw);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, parsedDate - Date.now());
  }
  return 0;
}

/**
 * Maps an upstream Gemini HTTP error status to a clean application error code and HTTP status.
 */
export function mapUpstreamErrorStatus(upstreamStatus) {
  if (upstreamStatus === 429) {
    return {
      httpStatus: 429,
      code: "rate_limited",
      defaultMessage:
        "The AI usage limit was reached. Please wait a moment and try again.",
    };
  }
  if (upstreamStatus === 401 || upstreamStatus === 403) {
    return {
      httpStatus: 502,
      code: "auth",
      defaultMessage: "The AI service rejected the server's API key.",
    };
  }
  if (upstreamStatus === 404) {
    return {
      httpStatus: 502,
      code: "model_not_found",
      defaultMessage:
        "The configured Gemini model is not available on this account.",
    };
  }
  if (upstreamStatus === 400) {
    return {
      httpStatus: 502,
      code: "upstream_bad_request",
      defaultMessage:
        "The AI service could not process this request (invalid request or model).",
    };
  }
  if (upstreamStatus === 503) {
    return {
      httpStatus: 503,
      code: "service_unavailable",
      defaultMessage:
        "The AI service is temporarily experiencing high demand. Please try again in a moment.",
    };
  }
  return {
    httpStatus: 502,
    code: "upstream_error",
    defaultMessage:
      "The AI service encountered an unexpected error. Please try again.",
  };
}

/**
 * Records a lightweight usage event in server memory without logging sensitive data.
 */
export function recordGeminiUsage({
  feature,
  model,
  success,
  status,
  fallbackUsed = false,
  errorCode = "",
} = {}) {
  const safeFeature = String(feature || "unknown");
  const safeModel = String(model || "unknown");
  const timestamp = new Date().toISOString();

  const entry = {
    feature: safeFeature,
    model: safeModel,
    timestamp,
    success: Boolean(success),
    status: Number(status) || 0,
    fallbackUsed: Boolean(fallbackUsed),
    ...(errorCode ? { errorCode: String(errorCode) } : {}),
  };

  usageEvents.push(entry);
  if (usageEvents.length > MAX_USAGE_LOG_ENTRIES) {
    usageEvents.shift();
  }

  const featureStats = usageCountsByFeature.get(safeFeature) || {
    totalRequests: 0,
    successCount: 0,
    failureCount: 0,
    fallbackCount: 0,
  };
  featureStats.totalRequests += 1;
  if (success) featureStats.successCount += 1;
  else featureStats.failureCount += 1;
  if (fallbackUsed) featureStats.fallbackCount += 1;
  usageCountsByFeature.set(safeFeature, featureStats);

  const modelStats = usageCountsByModel.get(safeModel) || {
    totalRequests: 0,
    successCount: 0,
    failureCount: 0,
    rateLimitedCount: 0,
  };
  modelStats.totalRequests += 1;
  if (success) modelStats.successCount += 1;
  else modelStats.failureCount += 1;
  if (status === 429) modelStats.rateLimitedCount += 1;
  usageCountsByModel.set(safeModel, modelStats);

  return entry;
}

/**
 * Returns a snapshot of internal server-side Gemini request counts.
 * Explicitly distinguishes internal application request tracking from Google AI Studio's quota dashboard.
 */
export function getGeminiUsageSummary() {
  return {
    trackingScope: "internal_process_memory",
    note: "Internal application request counts since server process start. Does not represent live Google AI Studio remaining quota.",
    totalAttempts: usageEvents.length,
    recentEvents: [...usageEvents],
    byFeature: Object.fromEntries(usageCountsByFeature.entries()),
    byModel: Object.fromEntries(usageCountsByModel.entries()),
  };
}

/**
 * Clears in-memory usage tracking (used in unit tests).
 */
export function clearGeminiUsageLog() {
  usageEvents.length = 0;
  usageCountsByFeature.clear();
  usageCountsByModel.clear();
}

/**
 * Executes a Gemini API request across a bounded model fallback chain.
 * - Retries with the next compatible fallback model ONLY on 429 (quota/rate limit) or 503 (transient overload).
 * - Never retries 400 (bad request), 401/403 (auth), 404 (unsupported model), 500/502, timeouts, or network errors.
 * - Respects short Retry-After headers when switching or reporting rate-limit errors.
 */
export async function executeWithModelFallback({
  feature,
  models,
  requestFn,
  executeForModel,
  apiKey = "",
  logPrefix = "[Gemini]",
  maxTotalBudgetMs = 52000,
} = {}) {
  const invokeRequest =
    typeof requestFn === "function" ? requestFn : executeForModel;

  const modelChain = Array.from(
    new Set((Array.isArray(models) ? models : []).filter(Boolean))
  ).slice(0, MAX_MODEL_ATTEMPTS);

  if (modelChain.length === 0) {
    throw new Error("No Gemini model configured for request.");
  }

  const startTime = Date.now();
  let lastResponse = null;
  let lastModel = modelChain[0];
  let lastRetryAfterMs = 0;

  for (let idx = 0; idx < modelChain.length; idx += 1) {
    const currentModel = modelChain[idx];
    const fallbackUsed = idx > 0;
    lastModel = currentModel;

    // Budget timeouts so the primary model never consumes the entire window if fallbacks exist
    const elapsedSoFar = Date.now() - startTime;
    const remainingBudget = Math.max(5000, maxTotalBudgetMs - elapsedSoFar);
    const hasRemainingFallbacks = idx < modelChain.length - 1;

    let perAttemptTimeoutMs = remainingBudget;
    if (hasRemainingFallbacks) {
      if (idx === 0) {
        // Give primary model up to 26s; if it hangs or queues, fallback can take over promptly
        perAttemptTimeoutMs = Math.min(26000, remainingBudget);
      } else if (idx === 1) {
        // Give second model up to 18s
        perAttemptTimeoutMs = Math.min(18000, remainingBudget);
      }
    }

    let response;
    try {
      try {
        response = await invokeRequest(currentModel, perAttemptTimeoutMs);
      } catch (firstErr) {
        const isTimeout =
          firstErr?.name === "TimeoutError" || firstErr?.name === "AbortError";
        // Retry once on transient Node/undici socket closure ("fetch failed" / ECONNRESET) if not timed out
        if (!isTimeout) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          response = await invokeRequest(currentModel, perAttemptTimeoutMs);
        } else {
          throw firstErr;
        }
      }
    } catch (error) {
      const timedOut =
        error?.name === "TimeoutError" || error?.name === "AbortError";
      const status = timedOut ? 504 : 503;
      const errorCode = timedOut ? "timeout" : "network";

      recordGeminiUsage({
        feature,
        model: currentModel,
        success: false,
        status,
        fallbackUsed,
        errorCode,
      });

      const causeDetail = error?.cause?.message
        ? ` (cause: ${error.cause.message})`
        : "";
      const safeErrMsg = redactApiKey(
        `${String(error?.message || "")}${causeDetail}`,
        apiKey
      );
      console.error(
        `${logPrefix} stage="upstream_request" feature="${feature}" model="${currentModel}" status=${status} fallbackUsed=${fallbackUsed} errorName="${error?.name || "Error"}" message="${safeErrMsg}"`
      );

      // If another fallback model is available on a timeout or transient network error, try it
      if (hasRemainingFallbacks) {
        const nextModel = modelChain[idx + 1];
        console.warn(
          `${logPrefix} ${timedOut ? "Timeout" : "Network error"} on "${currentModel}" for feature="${feature}". Trying fallback model "${nextModel}"...`
        );
        continue;
      }

      return {
        ok: false,
        response: null,
        modelUsed: currentModel,
        fallbackUsed,
        attempts: idx + 1,
        status,
        errorCode,
        retryAfterMs: 0,
        error,
      };
    }

    lastResponse = response;

    if (response.ok) {
      recordGeminiUsage({
        feature,
        model: currentModel,
        success: true,
        status: response.status || 200,
        fallbackUsed,
      });

      return {
        ok: true,
        response,
        modelUsed: currentModel,
        fallbackUsed,
        attempts: idx + 1,
        status: response.status || 200,
        errorCode: "",
        retryAfterMs: 0,
      };
    }

    const upstreamStatus = response.status || 502;
    const retryAfterHeader =
      typeof response.headers?.get === "function"
        ? response.headers.get("retry-after")
        : null;
    const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
    if (retryAfterMs > 0) {
      lastRetryAfterMs = retryAfterMs;
    }

    const mapped = mapUpstreamErrorStatus(upstreamStatus);
    recordGeminiUsage({
      feature,
      model: currentModel,
      success: false,
      status: upstreamStatus,
      fallbackUsed,
      errorCode: mapped.code,
    });

    const canFallback =
      hasRemainingFallbacks &&
      isQuotaOrTransientCapacityStatus(upstreamStatus);

    if (canFallback) {
      const nextModel = modelChain[idx + 1];
      console.warn(
        `${logPrefix} Model "${currentModel}" returned ${upstreamStatus} for feature="${feature}". Switching to fallback model "${nextModel}"...`
      );
      if (retryAfterMs > 0 && retryAfterMs <= MAX_INLINE_RETRY_AFTER_MS) {
        await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
      }
      continue;
    }

    // Non-retryable error (400, 401, 403, 404, 500, 502) or final fallback model exhausted
    let reason = "";
    try {
      const errBody = await response.json();
      reason = redactApiKey(
        String(errBody?.error?.message ?? ""),
        apiKey
      ).slice(0, 300);
    } catch {
      reason = "";
    }

    console.error(
      `${logPrefix} stage="upstream_response" feature="${feature}" model="${currentModel}" upstreamStatus=${upstreamStatus} fallbackUsed=${fallbackUsed} reason="${reason}"`
    );

    return {
      ok: false,
      response,
      modelUsed: currentModel,
      fallbackUsed,
      attempts: idx + 1,
      status: mapped.httpStatus,
      upstreamStatus,
      errorCode: mapped.code,
      defaultMessage: mapped.defaultMessage,
      reason,
      retryAfterMs: lastRetryAfterMs,
    };
  }

  return {
    ok: false,
    response: lastResponse,
    modelUsed: lastModel,
    fallbackUsed: modelChain.length > 1,
    attempts: modelChain.length,
    status: 502,
    errorCode: "upstream_error",
    defaultMessage: "The AI service is temporarily unavailable.",
    reason: "",
    retryAfterMs: lastRetryAfterMs,
  };
}
