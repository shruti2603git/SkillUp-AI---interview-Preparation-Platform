// API route to generate interview questions using Gemini

import { createHash } from "node:crypto";
import {
  GEMINI_INTERACTIONS_ENDPOINT,
  buildQuestionPrompt,
  createMockQuestion,
  interviewQuestionSchema,
} from "../../../../lib/interviewAi.js";
import {
  executeWithModelFallback,
  getFeatureModelChain,
} from "../../../../lib/geminiModels.js";

const REQUEST_TIMEOUT_MS = 30000;
const serverQuestionInFlight = new Map();
let lastSeenFetchRef = globalThis.fetch;

function ensureInFlightFreshForFetch() {
  if (globalThis.fetch !== lastSeenFetchRef) {
    lastSeenFetchRef = globalThis.fetch;
    serverQuestionInFlight.clear();
  }
}

function buildQuestionRequestHash(payload) {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 32);
}

function errorResponse(message, status, code) {
  return Response.json({ error: message, code }, { status });
}

async function requestQuestionInteraction(model, prompt, apiKey, timeoutMs) {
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
        schema: interviewQuestionSchema,
      },
      generation_config: {
        thinking_level: "low",
        temperature: 0.5,
      },
      store: false,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body", 400, "bad_request");
  }

  const {
    jobTitle = "Software Engineer",
    companyName = "",
    jobDescription = "",
    resumeText = "",
    experienceLevel = "Fresher / Entry Level",
    difficulty = "Medium",
    interviewType = "Mixed interview",
    questionCount = 5,
    history = [],
  } = body || {};

  const isMock = process.env.INTERVIEW_MOCK === "true";
  const apiKey = process.env.GEMINI_API_KEY;

  if (isMock) {
    const questionNumber = (history?.length || 0) + 1;
    return Response.json({
      ...createMockQuestion({
        jobTitle,
        experienceLevel,
        interviewType,
        questionCount,
        questionNumber,
      }),
      mock: true,
    });
  }

  if (!apiKey) {
    return errorResponse(
      "Interview question generation is not configured on the server (missing GEMINI_API_KEY).",
      503,
      "not_configured"
    );
  }

  ensureInFlightFreshForFetch();
  const models = getFeatureModelChain("interview_question");
  const requestKey = buildQuestionRequestHash({
    models,
    jobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
    questionCount,
    history,
  });

  if (serverQuestionInFlight.has(requestKey)) {
    try {
      const sharedOutput = await serverQuestionInFlight.get(requestKey);
      return Response.json(sharedOutput);
    } catch {
      // Fall through if previous in-flight request failed
    }
  }

  const prompt = buildQuestionPrompt({
    jobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
    questionCount,
    history,
  });

  let resolveInFlight;
  let rejectInFlight;
  const inFlightPromise = new Promise((resolve, reject) => {
    resolveInFlight = resolve;
    rejectInFlight = reject;
  });
  inFlightPromise.catch(() => {});
  serverQuestionInFlight.set(requestKey, inFlightPromise);

  try {
    const fallbackResult = await executeWithModelFallback({
      feature: "interview_question",
      models,
      apiKey,
      logPrefix: "[InterviewQuestion]",
      requestFn: (model) =>
        requestQuestionInteraction(model, prompt, apiKey, REQUEST_TIMEOUT_MS),
    });

    if (!fallbackResult.ok) {
      rejectInFlight(
        fallbackResult.error || new Error(`Upstream status ${fallbackResult.status}`)
      );
      if (fallbackResult.errorCode === "timeout") {
        return errorResponse(
          "The AI interviewer service took too long to prepare the question. Please try again.",
          504,
          "timeout"
        );
      }
      if (fallbackResult.errorCode === "network") {
        return errorResponse(
          "Could not reach the AI interviewer service. Please check your connection and try again.",
          503,
          "network"
        );
      }
      return errorResponse(
        fallbackResult.defaultMessage ||
          "The AI interviewer encountered an error. Please try again.",
        fallbackResult.status || 502,
        fallbackResult.errorCode || "upstream_error"
      );
    }

    const { response } = fallbackResult;

    const data = await response.json();
    const output = parseInteractionsOutput(
      data,
      (history?.length || 0) + 1,
      questionCount
    );
    if (!output) {
      rejectInFlight(new Error("Invalid question payload"));
      return errorResponse(
        "The AI returned an unreadable interview question response. Please try again.",
        502,
        "bad_response"
      );
    }

    resolveInFlight(output);
    return Response.json(output);
  } catch (error) {
    rejectInFlight(error);
    const safeMsg = String(error?.message || "").replaceAll(
      apiKey || "__none__",
      "[redacted]"
    );
    console.error("[InterviewQuestion] Error generating question:", safeMsg);
    return errorResponse(
      "The AI interviewer encountered an unexpected error. Please try again.",
      502,
      "upstream_error"
    );
  } finally {
    serverQuestionInFlight.delete(requestKey);
  }
}

function parseInteractionsOutput(data, defaultQuestionNumber = 1, defaultTotal = 5) {
  const text = data?.steps
    ?.filter((step) => step?.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part?.type === "text")
    .map((part) => part.text ?? "")
    .join("");

  if (!text || !text.trim()) return null;

  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed.question !== "string" || !parsed.question.trim()) {
      return null;
    }
    return {
      question: parsed.question.trim(),
      questionNumber: Number(parsed.questionNumber) || defaultQuestionNumber,
      totalTarget: Number(parsed.totalTarget) || defaultTotal,
      type: typeof parsed.type === "string" && parsed.type.trim() ? parsed.type.trim() : "Technical",
      focusArea:
        typeof parsed.focusArea === "string" && parsed.focusArea.trim()
          ? parsed.focusArea.trim()
          : "Core Concepts",
    };
  } catch {
    return null;
  }
}
