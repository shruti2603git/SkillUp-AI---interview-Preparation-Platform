import crypto from "node:crypto";
import {
  MAX_JOB_DESCRIPTION_CHARS,
  MAX_RESUME_CHARS,
  buildAnalysisPrompt,
  createMockFeedback,
  feedbackResponseSchema,
  normalizeFeedback,
} from "../../../lib/resumeAnalysis.js";
import {
  GEMINI_INTERACTIONS_ENDPOINT,
  executeWithModelFallback,
  getFeatureModelChain,
  redactApiKey,
} from "../../../lib/geminiModels.js";

// Server-only. GEMINI_API_KEY is read from the environment and never sent to
// the browser. Set RESUME_ANALYSIS_MOCK=true to return fake feedback without
// calling Gemini (no quota used).
const REQUEST_TIMEOUT_MS = 60000;
const SERVER_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_SERVER_CACHE_ENTRIES = 25;

const serverAnalysisCache = new Map();
const inFlightAnalysisRequests = new Map();
let lastObservedFetch = globalThis.fetch;

function errorResponse(message, status, code) {
  return Response.json({ error: message, code }, { status });
}

function trimText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Computes a privacy-safe SHA-256 hash key over the normalized inputs and primary model.
 * Never stores raw resume content in the cache key or value.
 */
export function buildServerAnalysisCacheKey({
  resumeText = "",
  jobTitle = "",
  companyName = "",
  jobDescription = "",
  primaryModel = "",
} = {}) {
  const hash = crypto
    .createHash("sha256")
    .update(
      `${primaryModel}|${jobTitle.trim().toLowerCase()}|${companyName
        .trim()
        .toLowerCase()}|${jobDescription.trim()}|${resumeText.trim()}`
    )
    .digest("hex");
  return `ra_${hash}`;
}

export function clearServerResumeAnalysisCache() {
  serverAnalysisCache.clear();
  inFlightAnalysisRequests.clear();
}

async function requestInteractions(model, prompt, apiKey, timeoutMs) {
  return await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      model,
      input: prompt,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: feedbackResponseSchema,
      },
      generation_config: {
        thinking_level: "low",
        temperature: 0.3,
      },
      store: false,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function parseModelOutput(data) {
  const text = data?.steps
    ?.filter((step) => step?.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part?.type === "text")
    .map((part) => part.text ?? "")
    .join("");
  return normalizeFeedback(JSON.parse(text));
}

export async function POST(request) {
  const startTime = Date.now();

  // If globalThis.fetch was replaced (e.g. in unit tests), clear server cache so test stubs are always exercised.
  if (globalThis.fetch !== lastObservedFetch) {
    clearServerResumeAnalysisCache();
    lastObservedFetch = globalThis.fetch;
  }

  let body;
  try {
    body = await request.json();
  } catch {
    console.error(
      `[ResumeAnalysis] stage="validation" status=400 elapsedMs=${Date.now() - startTime} error="Invalid request body"`
    );
    return errorResponse("Invalid request body.", 400, "bad_request");
  }

  const resumeText = trimText(body?.resumeText, MAX_RESUME_CHARS);
  const jobTitle = trimText(body?.jobTitle, 200);
  const companyName = trimText(body?.companyName, 200);
  const jobDescription = trimText(body?.jobDescription, MAX_JOB_DESCRIPTION_CHARS);
  const bypassCache = body?.bypassCache === true;

  const hasApiKey = Boolean(process.env.GEMINI_API_KEY);
  const isMock = process.env.RESUME_ANALYSIS_MOCK === "true";
  const modelChain = getFeatureModelChain("resume_analysis");
  const primaryModel = modelChain[0];

  console.log(
    `[ResumeAnalysis] Request received. stage="validation" hasApiKey=${hasApiKey} mockMode=${isMock} primaryModel="${primaryModel}" resumeChars=${resumeText.length} hasJobTitle=${Boolean(jobTitle)} hasJobDesc=${Boolean(jobDescription)}`
  );

  if (resumeText.length < 50) {
    console.warn(
      `[ResumeAnalysis] stage="validation" status=400 elapsedMs=${Date.now() - startTime} error="Resume text too short (${resumeText.length} chars)"`
    );
    return errorResponse(
      "Not enough resume text to analyze. Scanned or image-only PDFs are not supported.",
      400,
      "empty_resume"
    );
  }

  if (isMock) {
    console.log(
      `[ResumeAnalysis] stage="mock" status=200 elapsedMs=${Date.now() - startTime} Returning mock feedback`
    );
    return Response.json({
      feedback: createMockFeedback({ jobTitle, jobDescription }),
      mock: true,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error(
      `[ResumeAnalysis] stage="preflight" status=503 elapsedMs=${Date.now() - startTime} error="Missing GEMINI_API_KEY"`
    );
    return errorResponse(
      "Resume analysis is not configured on the server (missing GEMINI_API_KEY).",
      503,
      "not_configured"
    );
  }

  const cacheKey = buildServerAnalysisCacheKey({
    resumeText,
    jobTitle,
    companyName,
    jobDescription,
    primaryModel,
  });

  if (!bypassCache) {
    const cached = serverAnalysisCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < SERVER_CACHE_TTL_MS) {
      return Response.json({
        feedback: cached.feedback,
        model: cached.model,
        fallbackUsed: cached.fallbackUsed,
        cached: true,
      });
    }
    if (cached) {
      serverAnalysisCache.delete(cacheKey);
    }

    if (inFlightAnalysisRequests.has(cacheKey)) {
      try {
        const sharedResult = await inFlightAnalysisRequests.get(cacheKey);
        return Response.json(sharedResult.payload, { status: sharedResult.status });
      } catch {
        // If the in-flight request failed, continue with normal flow
      }
    }
  }

  const analysisPrompt = buildAnalysisPrompt({
    resumeText,
    jobTitle,
    companyName,
    jobDescription,
  });

  const runAnalysis = async () => {
    const result = await executeWithModelFallback({
      feature: "resume_analysis",
      models: modelChain,
      apiKey,
      logPrefix: "[ResumeAnalysis]",
      maxTotalBudgetMs: 50000,
      requestFn: (model, attemptTimeoutMs) =>
        requestInteractions(
          model,
          analysisPrompt,
          apiKey,
          attemptTimeoutMs || REQUEST_TIMEOUT_MS
        ),
    });

    const elapsedMs = Date.now() - startTime;

    if (!result.ok) {
      if (result.errorCode === "timeout") {
        return {
          status: 504,
          payload: {
            error: "The AI service took too long to respond. Please try again.",
            code: "timeout",
          },
        };
      }
      if (result.errorCode === "network") {
        return {
          status: 503,
          payload: {
            error:
              "Could not reach the AI service. Check your connection and try again.",
            code: "network",
          },
        };
      }
      if (result.errorCode === "rate_limited") {
        return {
          status: 429,
          payload: {
            error:
              "The AI usage limit was reached. Please wait a minute and try again.",
            code: "rate_limited",
          },
        };
      }
      if (result.errorCode === "auth") {
        return {
          status: 502,
          payload: {
            error: "The AI service rejected the server's API key.",
            code: "auth",
          },
        };
      }
      if (result.errorCode === "upstream_bad_request") {
        return {
          status: 502,
          payload: {
            error:
              "The AI service could not process this request (invalid request or model).",
            code: "upstream_bad_request",
          },
        };
      }
      if (result.errorCode === "model_not_found") {
        return {
          status: 502,
          payload: {
            error:
              "The configured AI model is not available. Update GEMINI_HIGH_REASONING_MODEL on the server.",
            code: "model_not_found",
          },
        };
      }
      if (result.errorCode === "service_unavailable") {
        return {
          status: 503,
          payload: {
            error:
              "The AI service is temporarily experiencing high demand. Please try again in a moment.",
            code: "service_unavailable",
          },
        };
      }
      return {
        status: 502,
        payload: {
          error:
            "The AI service is temporarily unavailable. Please try again later.",
          code: "upstream_error",
        },
      };
    }

    let feedback = null;
    try {
      const data = await result.response.json();
      feedback = parseModelOutput(data);
    } catch (parseError) {
      const safeParseMsg = redactApiKey(String(parseError?.message || ""), apiKey);
      console.error(
        `[ResumeAnalysis] stage="parsing" model="${result.modelUsed}" status=502 elapsedMs=${elapsedMs} parseError="${safeParseMsg}"`
      );
      feedback = null;
    }

    if (!feedback) {
      return {
        status: 502,
        payload: {
          error: "The AI returned an unreadable response. Please try again.",
          code: "bad_response",
        },
      };
    }

    if (serverAnalysisCache.size >= MAX_SERVER_CACHE_ENTRIES) {
      const oldestKey = serverAnalysisCache.keys().next().value;
      if (oldestKey) serverAnalysisCache.delete(oldestKey);
    }
    serverAnalysisCache.set(cacheKey, {
      feedback,
      model: result.modelUsed,
      fallbackUsed: result.fallbackUsed,
      timestamp: Date.now(),
    });

    console.log(
      `[ResumeAnalysis] stage="completed" model="${result.modelUsed}" fallbackUsed=${result.fallbackUsed} status=200 elapsedMs=${Date.now() - startTime} overallScore=${feedback.overallScore}`
    );

    return {
      status: 200,
      payload: {
        feedback,
        model: result.modelUsed,
        fallbackUsed: result.fallbackUsed,
      },
    };
  };

  const pendingPromise = runAnalysis();
  inFlightAnalysisRequests.set(cacheKey, pendingPromise);

  try {
    const outcome = await pendingPromise;
    return Response.json(outcome.payload, { status: outcome.status });
  } finally {
    inFlightAnalysisRequests.delete(cacheKey);
  }
}
