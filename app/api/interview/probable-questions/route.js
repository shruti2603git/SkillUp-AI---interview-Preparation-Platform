// API route to generate 20 probable interview questions in one batched request using Gemini

import { createHash } from "node:crypto";
import {
  GEMINI_INTERACTIONS_ENDPOINT,
  PROBABLE_QUESTIONS_COUNT,
  buildProbableQuestionsPrompt,
  buildProbableQuestionsRepairPrompt,
  createMockProbableQuestions,
  extractValidProbableQuestions,
  normalizeProbableQuestions,
  probableQuestionsSchema,
  resolveInterviewContextSource,
} from "../../../../lib/interviewAi.js";
import {
  executeWithModelFallback,
  getFeatureModelChain,
} from "../../../../lib/geminiModels.js";

const REQUEST_TIMEOUT_MS = 45000;
const serverProbableInFlight = new Map();
const serverProbableCache = new Map();
let lastSeenFetchRef = globalThis.fetch;

function ensureFreshForFetch() {
  if (globalThis.fetch !== lastSeenFetchRef) {
    lastSeenFetchRef = globalThis.fetch;
    serverProbableInFlight.clear();
    serverProbableCache.clear();
  }
}

function buildProbableRequestHash(payload) {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 32);
}

function errorResponse(message, status, code) {
  return Response.json({ error: message, code }, { status });
}

async function requestProbableQuestionsInteraction(
  model,
  prompt,
  apiKey,
  timeoutMs
) {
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
        schema: probableQuestionsSchema,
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

/**
 * Extracts raw textual model output from all supported Gemini Interactions API response structures:
 * - data.steps (standard Gemini Interactions model_output steps)
 * - data.outputs (alternate/legacy Interactions items)
 * - data.candidates (standard GenerateContent parts)
 */
export function extractProbableQuestionsRawText(data) {
  if (!data) return "";

  // 1. Check data.steps (standard Gemini Interactions format)
  if (Array.isArray(data?.steps)) {
    const text = data.steps
      .filter((step) => step?.type === "model_output")
      .flatMap((step) => step?.content ?? [])
      .filter((part) => part?.type === "text")
      .map((part) => part?.text ?? "")
      .join("");
    if (text.trim()) return text.trim();
  }

  // 2. Check data.outputs (alternate/legacy Interactions format)
  if (Array.isArray(data?.outputs)) {
    for (let i = data.outputs.length - 1; i >= 0; i--) {
      const item = data.outputs[i];
      if (typeof item?.text === "string" && item.text.trim()) {
        return item.text.trim();
      }
      if (Array.isArray(item?.content)) {
        const text = item.content
          .filter((part) => part?.type === "text")
          .map((part) => part?.text ?? "")
          .join("");
        if (text.trim()) return text.trim();
      }
    }
  }

  // 3. Check data.candidates (GenerateContent parts)
  if (Array.isArray(data?.candidates)) {
    const text = data.candidates
      .flatMap((cand) => cand?.content?.parts ?? [])
      .filter((part) => typeof part?.text === "string")
      .map((part) => part.text)
      .join("");
    if (text.trim()) return text.trim();
  }

  return "";
}

/**
 * Parses and extracts valid probable questions from a Gemini Interactions API response.
 */
function parseProbableQuestionsOutput(data) {
  const rawText = extractProbableQuestionsRawText(data);
  if (!rawText) return [];
  return extractValidProbableQuestions(rawText);
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body.", 400, "bad_request");
  }

  const rawJobTitle =
    typeof body?.jobTitle === "string" ? body.jobTitle.trim() : "";
  if (!rawJobTitle) {
    return errorResponse(
      "Please enter a target job role before generating probable interview questions.",
      400,
      "missing_job_title"
    );
  }

  const companyName =
    typeof body?.companyName === "string" ? body.companyName.trim() : "";
  const jobDescription =
    typeof body?.jobDescription === "string" ? body.jobDescription.trim() : "";
  const resumeText =
    typeof body?.resumeText === "string" ? body.resumeText.trim() : "";
  const experienceLevel =
    typeof body?.experienceLevel === "string" && body.experienceLevel.trim()
      ? body.experienceLevel.trim()
      : "Fresher / Entry Level";
  const difficulty =
    typeof body?.difficulty === "string" && body.difficulty.trim()
      ? body.difficulty.trim()
      : "Medium";
  const interviewType =
    typeof body?.interviewType === "string" && body.interviewType.trim()
      ? body.interviewType.trim()
      : "Mixed interview";

  const contextSource = resolveInterviewContextSource({
    resumeText,
    jobDescription,
  });

  const isMock = process.env.INTERVIEW_MOCK === "true";
  const apiKey = process.env.GEMINI_API_KEY;

  if (isMock) {
    const questions = createMockProbableQuestions({
      jobTitle: rawJobTitle,
      companyName,
      experienceLevel,
      difficulty,
      interviewType,
      resumeText,
      jobDescription,
    });
    return Response.json({
      questions,
      questionCount: questions.length,
      contextSource,
      mock: true,
      model: "mock",
    });
  }

  if (!apiKey) {
    return errorResponse(
      "Probable question generation is not configured on the server (missing GEMINI_API_KEY).",
      503,
      "not_configured"
    );
  }

  ensureFreshForFetch();
  const models = getFeatureModelChain("probable_questions");
  const requestKey = buildProbableRequestHash({
    models,
    jobTitle: rawJobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
  });

  if (serverProbableCache.has(requestKey)) {
    return Response.json(serverProbableCache.get(requestKey));
  }

  if (serverProbableInFlight.has(requestKey)) {
    try {
      const shared = await serverProbableInFlight.get(requestKey);
      return Response.json(shared);
    } catch {
      // Fall through if previous in-flight request failed
    }
  }

  const prompt = buildProbableQuestionsPrompt({
    jobTitle: rawJobTitle,
    companyName,
    jobDescription,
    resumeText,
    experienceLevel,
    difficulty,
    interviewType,
  });

  let resolveInFlight;
  let rejectInFlight;
  const inFlightPromise = new Promise((resolve, reject) => {
    resolveInFlight = resolve;
    rejectInFlight = reject;
  });
  inFlightPromise.catch(() => {});
  serverProbableInFlight.set(requestKey, inFlightPromise);

  try {
    const fallbackResult = await executeWithModelFallback({
      feature: "probable_questions",
      models,
      apiKey,
      logPrefix: "[ProbableQuestions]",
      requestFn: (model) =>
        requestProbableQuestionsInteraction(
          model,
          prompt,
          apiKey,
          REQUEST_TIMEOUT_MS
        ),
    });

    if (!fallbackResult.ok) {
      rejectInFlight(
        fallbackResult.error ||
          new Error(`Upstream status ${fallbackResult.status}`)
      );
      if (
        fallbackResult.errorCode === "timeout" ||
        fallbackResult.status === 504
      ) {
        return errorResponse(
          "Generating 20 interview questions timed out. Please try again.",
          504,
          "timeout"
        );
      }
      if (fallbackResult.errorCode === "network") {
        return errorResponse(
          "Could not reach the AI service to generate probable questions. Please check your connection and try again.",
          503,
          "network"
        );
      }
      if (
        fallbackResult.errorCode === "rate_limited" ||
        fallbackResult.status === 429
      ) {
        return errorResponse(
          fallbackResult.defaultMessage ||
            "The AI usage limit was reached. Please wait a moment and try again.",
          429,
          "rate_limited"
        );
      }
      if (
        fallbackResult.errorCode === "auth" ||
        fallbackResult.status === 401 ||
        fallbackResult.status === 403 ||
        fallbackResult.upstreamStatus === 401 ||
        fallbackResult.upstreamStatus === 403
      ) {
        return errorResponse(
          "The AI service rejected the server's API key. Please verify GEMINI_API_KEY.",
          401,
          "auth"
        );
      }
      return errorResponse(
        fallbackResult.defaultMessage ||
          "Could not generate 20 probable interview questions right now. Please try again.",
        fallbackResult.status || 502,
        fallbackResult.errorCode || "upstream_error"
      );
    }

    const { response, modelUsed } = fallbackResult;
    const data = await response.json().catch(() => ({}));
    let questions = parseProbableQuestionsOutput(data);

    // If initial response yielded between 1 and 19 valid questions, attempt bounded repair for the remainder
    if (questions.length > 0 && questions.length < PROBABLE_QUESTIONS_COUNT) {
      const neededCount = PROBABLE_QUESTIONS_COUNT - questions.length;
      console.warn(
        `[ProbableQuestions] Primary request returned ${questions.length} valid questions. Requesting ${neededCount} additional questions to reach 20...`
      );

      try {
        const repairPrompt = buildProbableQuestionsRepairPrompt({
          jobTitle: rawJobTitle,
          companyName,
          experienceLevel,
          difficulty,
          interviewType,
          existingQuestions: questions,
          neededCount,
        });

        const repairRes = await requestProbableQuestionsInteraction(
          modelUsed,
          repairPrompt,
          apiKey,
          20000
        );

        if (repairRes.ok) {
          const repairData = await repairRes.json().catch(() => ({}));
          const additional = parseProbableQuestionsOutput(repairData);
          const seen = new Set(
            questions.map((q) => q.question.toLowerCase().replace(/\s+/g, " "))
          );

          for (const item of additional) {
            const key = item.question.toLowerCase().replace(/\s+/g, " ");
            if (!seen.has(key)) {
              seen.add(key);
              questions.push(item);
              if (questions.length === PROBABLE_QUESTIONS_COUNT) break;
            }
          }
        }
      } catch (repairErr) {
        console.warn(
          `[ProbableQuestions] Targeted repair attempt failed:`,
          repairErr?.message
        );
      }
    }

    // If still under 20 and a secondary model exists in models that wasn't used yet, attempt 1 bounded fallback
    if (questions.length < PROBABLE_QUESTIONS_COUNT && models.length > 1) {
      const fallbackModel = models.find((m) => m !== modelUsed);
      if (fallbackModel) {
        console.warn(
          `[ProbableQuestions] Incomplete output (${questions.length}/20) from ${modelUsed}. Attempting fallback model ${fallbackModel}...`
        );
        try {
          const fallbackRes = await requestProbableQuestionsInteraction(
            fallbackModel,
            prompt,
            apiKey,
            REQUEST_TIMEOUT_MS
          );
          if (fallbackRes.ok) {
            const fallbackData = await fallbackRes.json().catch(() => ({}));
            const fallbackQuestions = parseProbableQuestionsOutput(fallbackData);
            if (fallbackQuestions.length === PROBABLE_QUESTIONS_COUNT) {
              questions = fallbackQuestions;
            } else if (fallbackQuestions.length > questions.length) {
              const seen = new Set(
                questions.map((q) => q.question.toLowerCase().replace(/\s+/g, " "))
              );
              for (const item of fallbackQuestions) {
                const key = item.question.toLowerCase().replace(/\s+/g, " ");
                if (!seen.has(key)) {
                  seen.add(key);
                  questions.push(item);
                  if (questions.length === PROBABLE_QUESTIONS_COUNT) break;
                }
              }
            }
          }
        } catch (fallbackErr) {
          console.warn(
            `[ProbableQuestions] Fallback model request failed:`,
            fallbackErr?.message
          );
        }
      }
    }

    // Final normalization to guarantee exactly 20 non-empty, sequential questions
    const finalNormalized = normalizeProbableQuestions(questions);

    if (!finalNormalized || finalNormalized.length !== PROBABLE_QUESTIONS_COUNT) {
      rejectInFlight(
        new Error(
          `Invalid probable questions payload (extracted ${questions.length} questions)`
        )
      );
      return errorResponse(
        "The AI service did not return a complete list of 20 probable interview questions. Please try again.",
        502,
        "invalid_ai_response"
      );
    }

    const finalPayload = {
      questions: finalNormalized,
      questionCount: finalNormalized.length,
      contextSource,
      mock: false,
      model: modelUsed,
    };

    serverProbableCache.set(requestKey, finalPayload);
    resolveInFlight(finalPayload);
    return Response.json(finalPayload);
  } catch (err) {
    rejectInFlight(err);
    const isTimeout =
      err?.name === "TimeoutError" || err?.name === "AbortError";
    return errorResponse(
      isTimeout
        ? "Generating 20 interview questions timed out. Please try again."
        : "Could not reach the AI service to generate probable questions. Please try again.",
      isTimeout ? 504 : 503,
      isTimeout ? "timeout" : "network"
    );
  } finally {
    serverProbableInFlight.delete(requestKey);
  }
}
