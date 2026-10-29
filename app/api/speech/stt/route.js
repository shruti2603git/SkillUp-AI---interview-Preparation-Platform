// Server-side Speech-to-Text (STT) route using Gemini Audio Understanding
// Accepts recorded candidate audio, automatically detects language (English, Marathi,
// Hindi, or mixed speech), transcribes verbatim, never stores audio permanently,
// and never exposes GEMINI_API_KEY to the client.

import {
  GEMINI_INTERACTIONS_ENDPOINT,
  MAX_AUDIO_BYTES,
  buildSttModelChain,
  buildTranscriptionPrompt,
  containsUnclearMarkers,
  createMockTranscription,
  normalizeAudioMimeType,
  transcriptionResponseSchema,
} from "../../../../lib/interviewStt.js";
import { executeWithModelFallback } from "../../../../lib/geminiModels.js";

const REQUEST_TIMEOUT_MS = 30000;

function errorResponse(message, status, code) {
  return Response.json({ error: message, code }, { status });
}

async function requestAudioTranscriptionInteraction({
  model,
  prompt,
  audioBase64,
  mimeType,
  apiKey,
  timeoutMs,
}) {
  return await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      model,
      input: [
        {
          type: "text",
          text: prompt,
        },
        {
          type: "audio",
          mime_type: mimeType,
          data: audioBase64,
        },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: transcriptionResponseSchema,
      },
      generation_config: {
        temperature: 0.0,
      },
      store: false,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function parseInteractionsTranscription(data) {
  let text = data?.steps
    ?.filter((step) => step?.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part?.type === "text")
    .map((part) => part.text ?? "")
    .join("");

  if (!text && Array.isArray(data?.outputs)) {
    text = data.outputs
      .filter((part) => part?.type === "text")
      .map((part) => part.text ?? "")
      .join("");
  }

  if (!text || !text.trim()) return null;
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object") return null;

  const transcript =
    typeof parsed.transcript === "string" ? parsed.transcript.trim() : "";
  const hasSpeech =
    typeof parsed.hasSpeech === "boolean"
      ? parsed.hasSpeech && Boolean(transcript)
      : Boolean(transcript);
  const detectedLanguage =
    typeof parsed.detectedLanguage === "string" && parsed.detectedLanguage.trim()
      ? parsed.detectedLanguage.trim()
      : hasSpeech
      ? "auto"
      : "none";
  const hasUnclearSegments = hasSpeech
    ? Boolean(parsed.hasUnclearSegments) || containsUnclearMarkers(transcript)
    : false;

  return {
    transcript: hasSpeech ? transcript : "",
    detectedLanguage,
    hasSpeech,
    hasUnclearSegments,
  };
}

export async function POST(request) {
  const contentType = request.headers.get("content-type") || "";

  let audioBase64 = "";
  let rawMimeType = "audio/webm";
  let byteLength = 0;
  let mockScenario = "";
  let questionContext = "";
  let jobTitle = "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const audioFile = formData.get("audio");
      mockScenario = String(formData.get("mockScenario") || "");
      questionContext = String(formData.get("questionContext") || "");
      jobTitle = String(formData.get("jobTitle") || "");

      if (!audioFile || typeof audioFile.arrayBuffer !== "function") {
        return errorResponse(
          "No audio recording was received. Please record your answer and try again.",
          400,
          "missing_audio"
        );
      }

      rawMimeType = audioFile.type || formData.get("mimeType") || "audio/webm";
      const arrayBuffer = await audioFile.arrayBuffer();
      byteLength = arrayBuffer.byteLength;

      if (byteLength === 0) {
        return errorResponse(
          "The recorded audio was empty. Please check your microphone and speak clearly.",
          400,
          "empty_audio"
        );
      }

      if (byteLength > MAX_AUDIO_BYTES) {
        return errorResponse(
          "The recorded audio exceeds the 10 MB size limit. Please keep individual answers concise.",
          413,
          "audio_too_large"
        );
      }

      audioBase64 = Buffer.from(arrayBuffer).toString("base64");
    } else {
      const body = await request.json();
      rawMimeType = body?.mimeType || "audio/webm";
      mockScenario = String(body?.mockScenario || "");
      questionContext = String(body?.questionContext || "");
      jobTitle = String(body?.jobTitle || "");

      const rawBase64 =
        typeof body?.audioBase64 === "string" ? body.audioBase64.trim() : "";

      if (!rawBase64) {
        return errorResponse(
          "No audio recording was received. Please record your answer and try again.",
          400,
          "missing_audio"
        );
      }

      const cleanBase64 = rawBase64.includes(",")
        ? rawBase64.split(",")[1].trim()
        : rawBase64;

      if (!cleanBase64) {
        return errorResponse(
          "The recorded audio was empty. Please check your microphone and speak clearly.",
          400,
          "empty_audio"
        );
      }

      const decodedBuffer = Buffer.from(cleanBase64, "base64");
      byteLength = decodedBuffer.byteLength;

      if (byteLength === 0) {
        return errorResponse(
          "The recorded audio was empty. Please check your microphone and speak clearly.",
          400,
          "empty_audio"
        );
      }

      if (byteLength > MAX_AUDIO_BYTES) {
        return errorResponse(
          "The recorded audio exceeds the 10 MB size limit. Please keep individual answers concise.",
          413,
          "audio_too_large"
        );
      }

      audioBase64 = cleanBase64;
    }
  } catch {
    return errorResponse(
      "Invalid audio transcription request payload.",
      400,
      "bad_request"
    );
  }

  const mimeType = normalizeAudioMimeType(rawMimeType);
  const isMock = process.env.INTERVIEW_MOCK === "true";
  const apiKey = process.env.GEMINI_API_KEY;

  if (isMock) {
    const mockResult = createMockTranscription({
      mockScenario,
    });
    return Response.json({
      ...mockResult,
      provider: "mock",
    });
  }

  if (!apiKey) {
    return errorResponse(
      "Gemini speech transcription is not configured on the server (missing GEMINI_API_KEY).",
      503,
      "not_configured"
    );
  }

  const prompt = buildTranscriptionPrompt({
    questionContext,
    jobTitle,
  });

  const modelChain = buildSttModelChain(process.env.GEMINI_STT_MODEL || "");

  const outcome = await executeWithModelFallback({
    feature: "interview_stt",
    models: modelChain,
    apiKey,
    logPrefix: "[GeminiSTT]",
    requestFn: (model) =>
      requestAudioTranscriptionInteraction({
        model,
        prompt,
        audioBase64,
        mimeType,
        apiKey,
        timeoutMs: REQUEST_TIMEOUT_MS,
      }),
  });

  if (!outcome.ok) {
    if (outcome.errorCode === "timeout") {
      return errorResponse(
        "Audio transcription timed out. You can retry transcribing your recording or type your answer below.",
        504,
        "timeout"
      );
    }
    if (outcome.errorCode === "network") {
      return errorResponse(
        "Could not reach the Gemini transcription service. Please check your connection and retry.",
        503,
        "network"
      );
    }
    if (outcome.errorCode === "rate_limited") {
      return errorResponse(
        "Gemini transcription rate limit reached. Please wait a moment and click Retry Transcription, or type your answer below.",
        429,
        "rate_limited"
      );
    }
    if (outcome.errorCode === "auth") {
      return errorResponse(
        "The AI service rejected the server's API key.",
        502,
        "auth"
      );
    }
    if (outcome.errorCode === "model_not_found") {
      return errorResponse(
        "The configured Gemini transcription model is not available on this account.",
        502,
        "model_not_found"
      );
    }
    if (outcome.errorCode === "upstream_bad_request") {
      return errorResponse(
        "Gemini could not process this audio transcription request (invalid request or model).",
        502,
        "upstream_bad_request"
      );
    }
    if (outcome.errorCode === "service_unavailable") {
      return errorResponse(
        "The Gemini transcription service is temporarily busy. Please retry in a moment.",
        503,
        "service_unavailable"
      );
    }
    return errorResponse(
      "Gemini could not transcribe the audio recording. Please retry or edit your answer manually.",
      502,
      "upstream_error"
    );
  }

  try {
    const rawData = await outcome.response.json();
    const result = parseInteractionsTranscription(rawData);

    if (!result) {
      return errorResponse(
        "Gemini returned an unreadable transcription response. Please retry.",
        502,
        "bad_response"
      );
    }

    return Response.json({
      transcript: result.transcript,
      detectedLanguage: result.detectedLanguage,
      hasSpeech: result.hasSpeech,
      hasUnclearSegments: Boolean(result.hasUnclearSegments),
      model: outcome.modelUsed,
      fallbackUsed: outcome.fallbackUsed,
      provider: "gemini",
      mock: false,
    });
  } catch {
    return errorResponse(
      "Failed to parse the transcription response from Gemini. Please retry.",
      502,
      "bad_response"
    );
  }
}
