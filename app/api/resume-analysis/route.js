import {
  MAX_JOB_DESCRIPTION_CHARS,
  MAX_RESUME_CHARS,
  buildAnalysisPrompt,
  createMockFeedback,
  feedbackResponseSchema,
  normalizeFeedback,
} from "@/lib/resumeAnalysis";

// Server-only. GEMINI_API_KEY is read from the environment and never sent to
// the browser. Set RESUME_ANALYSIS_MOCK=true to return fake feedback without
// calling Gemini (no quota used).
const DEFAULT_MODEL = "gemini-3.5-flash";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const REQUEST_TIMEOUT_MS = 60000;

function errorResponse(message, status, code) {
  return Response.json({ error: message, code }, { status });
}

function trimText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function requestInteractions(model, prompt, apiKey, timeoutMs) {
  return await fetch(GEMINI_ENDPOINT, {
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

  const hasApiKey = Boolean(process.env.GEMINI_API_KEY);
  const isMock = process.env.RESUME_ANALYSIS_MOCK === "true";
  const primaryModel = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  console.log(
    `[ResumeAnalysis] Request received. stage="validation" hasApiKey=${hasApiKey} mockMode=${isMock} model="${primaryModel}" resumeChars=${resumeText.length} hasJobTitle=${Boolean(jobTitle)} hasJobDesc=${Boolean(jobDescription)}`
  );

  if (resumeText.length < 50) {
    console.warn(
      `[ResumeAnalysis] stage="validation" status=400 elapsedMs=${Date.now() - startTime} error="Resume text too short (${resumeText.length} chars)"`
    );
    return errorResponse(
      "Not enough resume text to analyze. Scanned or image-only PDFs are not supported.",
      400,
      "empty_resume",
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
      "not_configured",
    );
  }

  const analysisPrompt = buildAnalysisPrompt({
    resumeText,
    jobTitle,
    companyName,
    jobDescription,
  });

  let activeModel = primaryModel;
  let upstream;
  console.log(
    `[ResumeAnalysis] stage="upstream_request" model="${activeModel}" elapsedMs=${Date.now() - startTime} Calling Gemini API`
  );

  try {
    upstream = await requestInteractions(
      activeModel,
      analysisPrompt,
      apiKey,
      REQUEST_TIMEOUT_MS,
    );
  } catch (error) {
    const elapsedMs = Date.now() - startTime;
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    console.error(
      `[ResumeAnalysis] stage="upstream_request" model="${activeModel}" status=${timedOut ? 504 : 503} elapsedMs=${elapsedMs} errorName="${error?.name}" message="${error?.message}"`
    );
    return errorResponse(
      timedOut
        ? "The AI service took too long to respond. Please try again."
        : "Could not reach the AI service. Check your connection and try again.",
      timedOut ? 504 : 503,
      timedOut ? "timeout" : "network",
    );
  }

  // If primary model hit 503 (high demand) or 429 (model-specific limit), attempt fallback
  if (!upstream.ok && (upstream.status === 503 || upstream.status === 429) && activeModel !== FALLBACK_MODEL) {
    console.warn(
      `[ResumeAnalysis] Primary model "${activeModel}" returned status ${upstream.status}. Retrying with fallback model "${FALLBACK_MODEL}"...`
    );
    activeModel = FALLBACK_MODEL;
    try {
      upstream = await requestInteractions(
        activeModel,
        analysisPrompt,
        apiKey,
        REQUEST_TIMEOUT_MS,
      );
    } catch (fallbackError) {
      console.error(
        `[ResumeAnalysis] Fallback model "${activeModel}" failed: ${fallbackError?.message}`
      );
    }
  }

  const elapsedMs = Date.now() - startTime;
  if (!upstream.ok) {
    let reason = "";
    try {
      const errorBody = await upstream.json();
      reason = String(errorBody?.error?.message ?? "")
        .replaceAll(apiKey, "[redacted]")
        .slice(0, 300);
    } catch {
      reason = "";
    }

    console.error(
      `[ResumeAnalysis] stage="upstream_response" model="${activeModel}" upstreamStatus=${upstream.status} elapsedMs=${elapsedMs} reason="${reason}"`
    );

    if (upstream.status === 429) {
      return errorResponse(
        "The AI usage limit was reached. Please wait a minute and try again.",
        429,
        "rate_limited",
      );
    }
    if (upstream.status === 401 || upstream.status === 403) {
      return errorResponse(
        "The AI service rejected the server's API key.",
        502,
        "auth",
      );
    }
    if (upstream.status === 400) {
      return errorResponse(
        "The AI service could not process this request (invalid request or model).",
        502,
        "upstream_bad_request",
      );
    }
    if (upstream.status === 404) {
      return errorResponse(
        "The configured AI model is not available. Update GEMINI_MODEL on the server.",
        502,
        "model_not_found",
      );
    }
    if (upstream.status === 503) {
      return errorResponse(
        "The AI service is temporarily experiencing high demand. Please try again in a moment.",
        503,
        "service_unavailable",
      );
    }
    return errorResponse(
      "The AI service is temporarily unavailable. Please try again later.",
      502,
      "upstream_error",
    );
  }

  let feedback = null;
  console.log(`[ResumeAnalysis] stage="parsing" model="${activeModel}" elapsedMs=${elapsedMs}`);
  try {
    const data = await upstream.json();
    feedback = parseModelOutput(data);
  } catch (parseError) {
    console.error(
      `[ResumeAnalysis] stage="parsing" model="${activeModel}" status=502 elapsedMs=${Date.now() - startTime} parseError="${parseError?.message}"`
    );
    feedback = null;
  }

  if (!feedback) {
    return errorResponse(
      "The AI returned an unreadable response. Please try again.",
      502,
      "bad_response",
    );
  }

  console.log(
    `[ResumeAnalysis] stage="completed" model="${activeModel}" status=200 elapsedMs=${Date.now() - startTime} overallScore=${feedback.overallScore}`
  );

  return Response.json({ feedback });
}
