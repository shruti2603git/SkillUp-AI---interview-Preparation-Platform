// Server-side Gemini Speech-to-Text (STT) helpers, prompts, and schemas.
// Kept separate from interview question generation and evaluation logic.

import {
  DEFAULT_FAST_MODEL,
  GEMINI_INTERACTIONS_ENDPOINT,
  getFeatureModelChain,
} from "./geminiModels.js";

export const DEFAULT_GEMINI_STT_MODEL = DEFAULT_FAST_MODEL;
export const FALLBACK_GEMINI_STT_MODEL = DEFAULT_FAST_MODEL;
export { GEMINI_INTERACTIONS_ENDPOINT };

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB safety limit for inline interview answers

export const SUPPORTED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp3",
  "audio/mpeg",
  "audio/mp4",
  "audio/m4a",
  "audio/aac",
  "audio/ogg",
  "audio/flac",
]);

/**
 * Builds the ordered, deduplicated list of Gemini models to attempt for STT.
 * Uses GEMINI_FAST_MODEL (default gemini-3.5-flash-lite) as primary, and only
 * includes a fallback to GEMINI_FAST_MODEL if an explicit custom override was provided.
 */
export function buildSttModelChain(preferredModel = "") {
  const custom = typeof preferredModel === "string" ? preferredModel.trim() : "";
  if (custom) {
    const fast = (process.env.GEMINI_FAST_MODEL || "").trim() || DEFAULT_FAST_MODEL;
    return Array.from(new Set([custom, fast].filter(Boolean)));
  }
  return getFeatureModelChain("interview_stt");
}

/**
 * Normalizes a browser MediaRecorder MIME type (e.g. "audio/webm;codecs=opus")
 * to a clean base MIME type accepted by the Gemini API.
 */
export function normalizeAudioMimeType(rawMimeType = "") {
  if (typeof rawMimeType !== "string" || !rawMimeType.trim()) {
    return "audio/webm";
  }
  const base = rawMimeType.split(";")[0].trim().toLowerCase();
  if (base === "audio/x-wav" || base === "audio/wave") {
    return "audio/wav";
  }
  if (base === "audio/mpeg") {
    return "audio/mp3";
  }
  if (base === "audio/m4a") {
    return "audio/mp4";
  }
  if (SUPPORTED_AUDIO_MIME_TYPES.has(base)) {
    return base;
  }
  return "audio/webm";
}

/**
 * Checks whether a transcript string contains explicit uncertainty markers
 * such as [unclear] or [?word?].
 */
export function containsUnclearMarkers(transcript = "") {
  if (typeof transcript !== "string" || !transcript) return false;
  return /\[(?:\s*unclear[^\]]*|\?[^\]]+\?)\]/i.test(transcript);
}

export const transcriptionResponseSchema = {
  type: "object",
  properties: {
    transcript: {
      type: "string",
      description:
        "Exact verbatim transcription of the spoken audio preserving original English, Marathi, Hindi, and mixed-language words. Uses [unclear] or [?word?] only where a spoken word is genuinely unintelligible. Empty string if no human speech is present.",
    },
    detectedLanguage: {
      type: "string",
      description:
        "Automatically detected language of the speech: 'en' for English, 'mr' for Marathi, 'hi' for Hindi, 'mr-en' for mixed Marathi-English, 'hi-en' for mixed Hindi-English, 'mixed' for multi-language speech, or 'none' if silent.",
    },
    hasSpeech: {
      type: "boolean",
      description:
        "True if discernible human speech was heard in the audio clip, false if only silence or background noise.",
    },
    hasUnclearSegments: {
      type: "boolean",
      description:
        "True if one or more words in the recording were mumbled, cut off, or low-confidence and marked with [unclear] or [?word?] for candidate review; false when all spoken words were clearly heard.",
    },
  },
  required: ["transcript", "detectedLanguage", "hasSpeech", "hasUnclearSegments"],
};

/**
 * Builds the verbatim speech-to-text instruction prompt for Gemini with automatic
 * language detection and high-accuracy intra-sentence code-switching support across
 * English, Marathi, and Hindi.
 */
export function buildTranscriptionPrompt({
  questionContext = "",
  jobTitle = "",
} = {}) {
  const cleanQuestion =
    typeof questionContext === "string" ? questionContext.trim().slice(0, 300) : "";
  const cleanRole =
    typeof jobTitle === "string" ? jobTitle.trim().slice(0, 100) : "";

  const contextSection =
    cleanQuestion || cleanRole
      ? `\nInterview Context: ${cleanRole ? `Role: ${cleanRole}. ` : ""}${cleanQuestion ? `Question: "${cleanQuestion}". ` : ""}(Use context only for domain vocabulary disambiguation; never answer the question).\n`
      : "";

  return `You are a high-accuracy verbatim speech-to-text (STT) engine for a job interview.
${contextSection}
Automatic Language & Code-Switching Detection:
- Detect spoken language: English ('en'), Marathi ('mr'), Hindi ('hi'), mixed Marathi-English ('mr-en'), mixed Hindi-English ('hi-en'), or 'mixed'.
- Support intra-sentence code-switching where English technical, workplace, and behavioral terms are embedded within Marathi or Hindi sentences:
  - Example (mr-en): "ज्या लोकांची working style वेगळी असते त्यांच्यासोबत काम करताना मी आधी त्यांची expectation समजून घेतो, आणि team performance सुधारण्यासाठी आम्ही सोबत काम करतो. जर काही deadline चा प्रॉब्लेम आला तर आम्ही task evaluate करतो आणि योग्य testing करतो."
  - Example (hi-en): "जब अलग working style वाले लोगों के साथ काम करना होता है, तो मैं पहले उनकी expectation समझता हूँ और team performance improve करने के लिए साथ काम करता हूँ।"

Strict Rules:
1. Verbatim transcription: Transcribe exactly what is spoken, word for word.
2. Script preservation: Keep Marathi and Hindi words in Devanagari script; keep spoken English technical/workplace terms in English Latin script (or natural Devanagari loanword form if inflected).
3. DO NOT translate between languages. DO NOT paraphrase or polish grammar.
4. If a word or phrase is genuinely unintelligible, mark only the unclear part as [unclear] and set hasUnclearSegments=true. Otherwise set hasUnclearSegments=false.
5. If silence or background noise with no speech, set hasSpeech=false, detectedLanguage="none", transcript="".
6. Return structured JSON matching the schema.`;
}

/**
 * Deterministic mock transcription helper used ONLY when INTERVIEW_MOCK=true
 * or in offline unit tests.
 */
export function createMockTranscription({ mockScenario = "" } = {}) {
  const scenario = String(mockScenario || "").trim().toLowerCase();

  if (scenario === "silence" || scenario === "empty") {
    return {
      transcript: "",
      detectedLanguage: "none",
      hasSpeech: false,
      hasUnclearSegments: false,
      mock: true,
    };
  }

  if (scenario === "mr" || scenario === "marathi") {
    return {
      transcript:
        "मी माझ्या प्रोजेक्टमध्ये फ्रंटएंड आणि बॅकएंड दोन्हीवर काम केले आहे.",
      detectedLanguage: "mr",
      hasSpeech: true,
      hasUnclearSegments: false,
      mock: true,
    };
  }

  if (scenario === "hi" || scenario === "hindi") {
    return {
      transcript:
        "मैंने अपने प्रोजेक्ट में फ्रंटएंड और बैकएंड दोनों पर काम किया है।",
      detectedLanguage: "hi",
      hasSpeech: true,
      hasUnclearSegments: false,
      mock: true,
    };
  }

  if (scenario === "hi-en" || scenario === "hinglish") {
    return {
      transcript:
        "मैंने इस प्रोजेक्ट में React और Node.js का उपयोग करके REST API बनाई और team performance improve करने के लिए deadlines व testing को manage किया।",
      detectedLanguage: "hi-en",
      hasSpeech: true,
      hasUnclearSegments: false,
      mock: true,
    };
  }

  if (scenario === "unclear") {
    return {
      transcript:
        "या प्रोजेक्टमध्ये मी React वापरून [unclear] तयार केले आणि योग्य testing केले.",
      detectedLanguage: "mr-en",
      hasSpeech: true,
      hasUnclearSegments: true,
      mock: true,
    };
  }

  if (
    scenario === "mixed" ||
    scenario === "mr-en" ||
    scenario === "adaptability"
  ) {
    return {
      transcript:
        "ज्या लोकांची working style वेगळी असते त्यांच्यासोबत काम करताना मी आधी त्यांची expectation समजून घेतो, आणि team performance सुधारण्यासाठी आम्ही सोबत काम करतो. जर काही deadline चा प्रॉब्लेम आला तर आम्ही task evaluate करतो आणि योग्य testing करतो.",
      detectedLanguage: "mr-en",
      hasSpeech: true,
      hasUnclearSegments: false,
      mock: true,
    };
  }

  return {
    transcript:
      "I built a full-stack web application using React, Next.js, and Node.js with structured API error handling.",
    detectedLanguage: "en",
    hasSpeech: true,
    hasUnclearSegments: false,
    mock: true,
  };
}
