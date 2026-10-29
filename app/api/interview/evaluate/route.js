// API route to evaluate the full or partial interview session using Gemini

import { createHash } from "node:crypto";
import {
  GEMINI_INTERACTIONS_ENDPOINT,
  buildEvaluationPrompt,
  createMockEvaluation,
  interviewEvaluationSchema,
  normalizeEvaluation,
  summarizeTranscript,
} from "../../../../lib/interviewAi.js";
import {
  executeWithModelFallback,
  getFeatureModelChain,
} from "../../../../lib/geminiModels.js";

const REQUEST_TIMEOUT_MS = 60000;
const SERVER_EVAL_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const SERVER_EVAL_CACHE_MAX_ENTRIES = 100;
const serverEvaluationCache = new Map();
const serverEvaluationInFlight = new Map();
let lastSeenFetchRef = globalThis.fetch;

function ensureCacheFreshForFetch() {
  if (globalThis.fetch !== lastSeenFetchRef) {
    lastSeenFetchRef = globalThis.fetch;
    serverEvaluationCache.clear();
    serverEvaluationInFlight.clear();
  }
}

export function clearServerEvaluationCache() {
  serverEvaluationCache.clear();
  serverEvaluationInFlight.clear();
}

function buildEvaluationCacheKey(payload) {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 32);
}

function getServerCachedEvaluation(cacheKey) {
  const entry = serverEvaluationCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > SERVER_EVAL_CACHE_TTL_MS) {
    serverEvaluationCache.delete(cacheKey);
    return null;
  }
  return entry.payload;
}

function setServerCachedEvaluation(cacheKey, payload) {
  if (!payload?.evaluation) return;
  if (serverEvaluationCache.size >= SERVER_EVAL_CACHE_MAX_ENTRIES) {
    const oldestKey = serverEvaluationCache.keys().next().value;
    if (oldestKey) serverEvaluationCache.delete(oldestKey);
  }
  serverEvaluationCache.set(cacheKey, {
    cachedAt: Date.now(),
    payload,
  });
}

function errorResponse(message, status, code) {
  return Response.json({ error: message, code }, { status });
}

async function requestEvaluationInteraction(model, prompt, apiKey, timeoutMs) {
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
        schema: interviewEvaluationSchema,
      },
      generation_config: {
        thinking_level: "low",
        temperature: 0.2,
      },
      store: false,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function parseInteractionsJson(data) {
  const text = data?.steps
    ?.filter((step) => step?.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part?.type === "text")
    .map((part) => part.text ?? "")
    .join("");

  if (!text || !text.trim()) return null;
  return JSON.parse(text);
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON request body.", 400, "bad_request");
  }

  const {
    sessionId = "",
    jobTitle = "Software Engineer",
    companyName = "",
    jobDescription = "",
    resumeText = "",
    experienceLevel = "Fresher / Entry Level",
    difficulty = "Medium",
    interviewType = "Mixed interview",
    questionCount = 5,
    transcript = [],
  } = body || {};

  if (!Array.isArray(transcript)) {
    return errorResponse(
      "Transcript must be an array of recorded turns.",
      400,
      "bad_request"
    );
  }

  const summary = summarizeTranscript(transcript, questionCount);
  if (summary.evaluatedAnswersCount === 0) {
    return errorResponse(
      "No answer was recorded during this session. Please answer at least one question before generating an evaluation report.",
      400,
      "empty_transcript"
    );
  }

  const isMock = process.env.INTERVIEW_MOCK === "true";
  const apiKey = process.env.GEMINI_API_KEY;

  if (isMock) {
    const evaluation = createMockEvaluation({
      jobTitle,
      experienceLevel,
      transcript: summary.dedupedTurns,
      questionCount: summary.targetQuestionCount,
      sessionId,
    });
    return Response.json({
      evaluation,
      mock: true,
      evaluationSource: "mock",
    });
  }

  if (!apiKey) {
    return errorResponse(
      "Interview evaluation is not configured on the server (missing GEMINI_API_KEY).",
      503,
      "not_configured"
    );
  }

  ensureCacheFreshForFetch();
  const models = getFeatureModelChain("interview_evaluate");
  const cacheKey = buildEvaluationCacheKey({
    models,
    sessionId,
    jobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
    questionCount: summary.targetQuestionCount,
    turns: summary.dedupedTurns.map((t) => ({
      q: t.question,
      a: t.answer,
      n: t.questionNumber,
      f: Boolean(t.isFollowUp),
    })),
  });

  const cachedPayload = getServerCachedEvaluation(cacheKey);
  if (cachedPayload) {
    return Response.json({
      ...cachedPayload,
      cached: true,
    });
  }

  if (serverEvaluationInFlight.has(cacheKey)) {
    try {
      const inFlightPayload = await serverEvaluationInFlight.get(cacheKey);
      return Response.json({
        ...inFlightPayload,
        cached: true,
      });
    } catch {
      // Fall through if previous in-flight request failed
    }
  }

  const prompt = buildEvaluationPrompt({
    jobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
    transcript: summary.dedupedTurns,
    questionCount: summary.targetQuestionCount,
  });

  let resolveInFlight;
  let rejectInFlight;
  const inFlightPromise = new Promise((resolve, reject) => {
    resolveInFlight = resolve;
    rejectInFlight = reject;
  });
  inFlightPromise.catch(() => {});
  serverEvaluationInFlight.set(cacheKey, inFlightPromise);

  try {
    const fallbackResult = await executeWithModelFallback({
      feature: "interview_evaluate",
      models,
      apiKey,
      logPrefix: "[InterviewEvaluate]",
      maxTotalBudgetMs: 50000,
      requestFn: (model, attemptTimeoutMs) =>
        requestEvaluationInteraction(
          model,
          prompt,
          apiKey,
          attemptTimeoutMs || REQUEST_TIMEOUT_MS
        ),
    });

    if (!fallbackResult.ok) {
      rejectInFlight(
        fallbackResult.error || new Error(`Upstream status ${fallbackResult.status}`)
      );
      if (fallbackResult.errorCode === "timeout") {
        return errorResponse(
          "The AI evaluation service took too long to respond. Your transcript is saved — please retry evaluation.",
          504,
          "timeout"
        );
      }
      if (fallbackResult.errorCode === "network") {
        return errorResponse(
          "Could not reach the AI evaluation service. Please check your connection and retry.",
          503,
          "network"
        );
      }
      return errorResponse(
        fallbackResult.defaultMessage ||
          "The AI evaluation service encountered an error. Please retry.",
        fallbackResult.status || 502,
        fallbackResult.errorCode || "upstream_error"
      );
    }

    const { response: upstream, modelUsed: activeModel } = fallbackResult;

    let evaluation = null;
    try {
      const data = await upstream.json();
      const rawParsed = parseInteractionsJson(data);
      evaluation = normalizeEvaluation(rawParsed, {
        transcript: summary.dedupedTurns,
        questionCount: summary.targetQuestionCount,
        evaluationSource: "ai",
        sessionId,
      });
    } catch (parseErr) {
      console.error(
        `[InterviewEvaluate] stage="parsing" model="${activeModel}" error="${parseErr?.message}"`
      );
      evaluation = null;
    }

    if (!evaluation) {
      rejectInFlight(new Error("Invalid evaluation payload"));
      return errorResponse(
        "The AI returned an unreadable evaluation response. Please retry evaluation.",
        502,
        "bad_response"
      );
    }

    const responsePayload = {
      evaluation,
      mock: false,
      evaluationSource: "ai",
    };

    setServerCachedEvaluation(cacheKey, responsePayload);
    resolveInFlight(responsePayload);

    return Response.json(responsePayload);
  } finally {
    serverEvaluationInFlight.delete(cacheKey);
  }
}
