// API route to evaluate conversational turn and decide follow-up or next question

import { createHash } from "node:crypto";
import {
  GEMINI_INTERACTIONS_ENDPOINT,
  buildTurnPrompt,
  createMockTurn,
  interviewTurnSchema,
} from "../../../../lib/interviewAi.js";
import {
  executeWithModelFallback,
  getFeatureModelChain,
} from "../../../../lib/geminiModels.js";

const REQUEST_TIMEOUT_MS = 30000;
const serverTurnInFlight = new Map();
let lastSeenFetchRef = globalThis.fetch;

function ensureInFlightFreshForFetch() {
  if (globalThis.fetch !== lastSeenFetchRef) {
    lastSeenFetchRef = globalThis.fetch;
    serverTurnInFlight.clear();
  }
}

function buildTurnRequestHash(payload) {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 32);
}

function errorResponse(message, status, code) {
  return Response.json({ error: message, code }, { status });
}

async function requestTurnInteraction(model, prompt, apiKey, timeoutMs) {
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
        schema: interviewTurnSchema,
      },
      generation_config: {
        thinking_level: "low",
        temperature: 0.4,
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
    currentQuestion = "",
    currentAnswer = "",
    history = [],
    mainQuestionsAsked = 1,
    isCurrentFollowUp = false,
  } = body || {};

  const isMock = process.env.INTERVIEW_MOCK === "true";
  const apiKey = process.env.GEMINI_API_KEY;

  if (isMock) {
    return Response.json({
      ...createMockTurn({
        jobTitle,
        experienceLevel,
        interviewType,
        mainQuestionsAsked,
        questionCount,
        currentAnswer,
        isCurrentFollowUp,
      }),
      mock: true,
    });
  }

  if (!apiKey) {
    return errorResponse(
      "Interview turn processing is not configured on the server (missing GEMINI_API_KEY).",
      503,
      "not_configured"
    );
  }

  ensureInFlightFreshForFetch();
  const models = getFeatureModelChain("interview_turn");
  const requestKey = buildTurnRequestHash({
    models,
    jobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
    questionCount,
    currentQuestion,
    currentAnswer,
    history,
    mainQuestionsAsked,
    isCurrentFollowUp,
  });

  if (serverTurnInFlight.has(requestKey)) {
    try {
      const sharedOutput = await serverTurnInFlight.get(requestKey);
      return Response.json(sharedOutput);
    } catch {
      // Fall through if previous in-flight request failed
    }
  }

  const prompt = buildTurnPrompt({
    jobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
    questionCount,
    currentQuestion,
    currentAnswer,
    history,
    mainQuestionsAsked,
  });

  let resolveInFlight;
  let rejectInFlight;
  const inFlightPromise = new Promise((resolve, reject) => {
    resolveInFlight = resolve;
    rejectInFlight = reject;
  });
  inFlightPromise.catch(() => {});
  serverTurnInFlight.set(requestKey, inFlightPromise);

  try {
    const fallbackResult = await executeWithModelFallback({
      feature: "interview_turn",
      models,
      apiKey,
      logPrefix: "[InterviewTurn]",
      requestFn: (model) =>
        requestTurnInteraction(model, prompt, apiKey, REQUEST_TIMEOUT_MS),
    });

    if (!fallbackResult.ok) {
      rejectInFlight(
        fallbackResult.error || new Error(`Upstream status ${fallbackResult.status}`)
      );
      if (fallbackResult.errorCode === "timeout") {
        return errorResponse(
          "The AI interviewer took too long to process your answer. Your response is preserved — please click Submit Answer to retry.",
          504,
          "timeout"
        );
      }
      if (fallbackResult.errorCode === "network") {
        return errorResponse(
          "Could not reach the AI interviewer service. Your response is preserved — please check your connection and retry.",
          503,
          "network"
        );
      }
      return errorResponse(
        fallbackResult.defaultMessage ||
          "The AI interviewer encountered an error. Please click Submit Answer to retry.",
        fallbackResult.status || 502,
        fallbackResult.errorCode || "upstream_error"
      );
    }

    const { response } = fallbackResult;

    const data = await response.json();
    const output = parseInteractionsOutput(data, mainQuestionsAsked);
    if (!output) {
      rejectInFlight(new Error("Invalid turn payload"));
      return errorResponse(
        "The AI interviewer returned an unreadable follow-up response. Please click Submit Answer to retry.",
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
    console.error("[InterviewTurn] Error in turn evaluation:", safeMsg);
    return errorResponse(
      "The AI interviewer encountered an unexpected error. Please click Submit Answer to retry.",
      502,
      "upstream_error"
    );
  } finally {
    serverTurnInFlight.delete(requestKey);
  }
}

function parseInteractionsOutput(data, mainQuestionsAsked = 1) {
  const text = data?.steps
    ?.filter((step) => step?.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part?.type === "text")
    .map((part) => part.text ?? "")
    .join("");

  if (!text || !text.trim()) return null;

  try {
    const parsed = JSON.parse(text);
    if (
      !parsed ||
      typeof parsed.spokenText !== "string" ||
      !parsed.spokenText.trim()
    ) {
      return null;
    }
    const isFollowUp = Boolean(parsed.isFollowUp);
    return {
      ...parsed,
      spokenText: parsed.spokenText.trim(),
      isFollowUp,
      isComplete: Boolean(parsed.isComplete),
      nextQuestionNumber: isFollowUp ? mainQuestionsAsked : mainQuestionsAsked + 1,
    };
  } catch {
    return null;
  }
}
