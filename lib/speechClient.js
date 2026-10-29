// Client-side helper for Speech Recording, Gemini STT, and Browser SpeechSynthesis (TTS).
// Uses Gemini STT (/api/speech/stt) with automatic language detection as the primary speech-to-text flow,
// browser Web Speech API as an explicit user-triggered fallback, and browser SpeechSynthesis for TTS.

/**
 * Pure, deterministic accumulator for Speech-To-Text recognition results.
 * Prevents duplicate final segments when Web Speech API re-emits finalized result indices,
 * preserves finalized phrases across continuous recognition restarts, and flushes any
 * trailing unfinalized interim speech when the user finishes speaking.
 */
export function createTranscriptAccumulator() {
  let committedHistory = [];
  let finalizedByIndex = new Map();
  let latestInterim = "";

  function buildCurrentRunFinal() {
    const indices = Array.from(finalizedByIndex.keys()).sort((a, b) => a - b);
    const parts = [];
    for (const idx of indices) {
      const piece = finalizedByIndex.get(idx);
      if (piece) parts.push(piece);
    }
    return parts.join(" ").trim();
  }

  function getFinalizedText() {
    const runFinal = buildCurrentRunFinal();
    return [...committedHistory, runFinal].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }

  function getLiveText() {
    const finalized = getFinalizedText();
    const interim = latestInterim.trim();
    if (!interim) return finalized;
    if (!finalized) return interim;
    return `${finalized} ${interim}`.replace(/\s+/g, " ").trim();
  }

  return {
    /**
     * Processes a Web Speech API onresult event (results list + resultIndex)
     * without duplicating already-finalized result indices.
     */
    processWebSpeechResults(results, resultIndex = 0) {
      if (!results || typeof results.length !== "number") {
        return { liveText: getLiveText(), finalizedText: getFinalizedText() };
      }

      const interimParts = [];
      const startIdx = Math.max(0, Number(resultIndex) || 0);

      for (let i = 0; i < results.length; i += 1) {
        const resultItem = results[i];
        if (!resultItem || !resultItem[0]) continue;
        const rawPiece =
          typeof resultItem[0].transcript === "string"
            ? resultItem[0].transcript.trim()
            : "";
        if (!rawPiece) continue;

        if (resultItem.isFinal) {
          finalizedByIndex.set(i, rawPiece);
        } else if (i >= startIdx) {
          interimParts.push(rawPiece);
        }
      }

      latestInterim = interimParts.join(" ").trim();
      return {
        liveText: getLiveText(),
        finalizedText: getFinalizedText(),
      };
    },

    /**
     * Processes an interim phrase.
     */
    processInterimPhrase(text) {
      latestInterim = typeof text === "string" ? text.trim() : "";
      return getLiveText();
    },

    /**
     * Processes a finalized phrase.
     */
    processFinalPhrase(text) {
      const phrase = typeof text === "string" ? text.trim() : "";
      latestInterim = "";
      if (phrase) {
        const lastCommitted = committedHistory[committedHistory.length - 1];
        if (lastCommitted !== phrase) {
          committedHistory.push(phrase);
        }
      }
      return getFinalizedText();
    },

    /**
     * Commits the current Web Speech run before an automatic continuous restart
     * so completed sentences are never lost across browser pauses.
     */
    commitCurrentRun() {
      const runFinal = buildCurrentRunFinal();
      if (runFinal) {
        committedHistory.push(runFinal);
      }
      finalizedByIndex.clear();
      if (latestInterim.trim()) {
        committedHistory.push(latestInterim.trim());
        latestInterim = "";
      }
      return getFinalizedText();
    },

    /**
     * Flushes any trailing interim text when the user clicks Done Speaking
     * so the tail of an answer is never lost if stop() resolves before a final event.
     */
    flushAll() {
      return this.commitCurrentRun();
    },

    getLiveText,
    getFinalizedText,

    reset() {
      committedHistory = [];
      finalizedByIndex.clear();
      latestInterim = "";
    },
  };
}

/**
 * Checks if browser supports required audio capture APIs
 */
export function checkBrowserAudioSupport() {
  if (typeof window === "undefined") {
    return { supported: false, reason: "Server environment" };
  }

  // Check secure context (getUserMedia requires HTTPS or localhost)
  if (
    typeof window.isSecureContext === "boolean" &&
    !window.isSecureContext &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    return {
      supported: false,
      insecureContext: true,
      reason:
        "Microphone access requires a secure connection (HTTPS or localhost). Please open this site over HTTPS.",
    };
  }

  if (!navigator?.mediaDevices?.getUserMedia) {
    return {
      supported: false,
      reason:
        "Your browser does not support microphone audio capture (navigator.mediaDevices.getUserMedia is unavailable). Please use Chrome, Edge, Safari, or Firefox.",
    };
  }

  const hasBrowserSpeechRecognition =
    typeof window.SpeechRecognition !== "undefined" ||
    typeof window.webkitSpeechRecognition !== "undefined";
  const hasMediaRecorderSupport = typeof window.MediaRecorder !== "undefined";

  return {
    supported: true,
    hasBrowserSpeechRecognition,
    hasMediaRecorderSupport,
  };
}

/**
 * Selects the best audio MIME type supported by the browser's MediaRecorder.
 */
export function selectSupportedRecorderMimeType() {
  if (typeof window === "undefined" || typeof window.MediaRecorder === "undefined") {
    return "audio/webm";
  }

  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/wav",
  ];

  if (typeof window.MediaRecorder.isTypeSupported === "function") {
    for (const mime of candidates) {
      if (window.MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
  }

  return "audio/webm";
}

/**
 * Creates a transient in-memory audio recorder using MediaRecorder for Gemini STT.
 * Never persists audio to disk or browser storage.
 */
export async function createGeminiAudioRecorder({ onError } = {}) {
  if (typeof window === "undefined" || !navigator?.mediaDevices?.getUserMedia) {
    throw new Error("Microphone audio capture is not supported in this browser.");
  }
  if (typeof window.MediaRecorder === "undefined") {
    throw new Error("MediaRecorder is not supported in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: 24000,
    },
  });

  const preferredMimeType = selectSupportedRecorderMimeType();
  let mediaRecorder;
  try {
    mediaRecorder = new window.MediaRecorder(stream, {
      mimeType: preferredMimeType,
      audioBitsPerSecond: 32000,
    });
  } catch {
    try {
      mediaRecorder = new window.MediaRecorder(stream, {
        mimeType: preferredMimeType,
        audioBitsPerSecond: 48000,
      });
    } catch {
      mediaRecorder = new window.MediaRecorder(stream);
    }
  }

  const chunks = [];
  let startedAt = 0;
  let stopped = false;

  const stopTracks = () => {
    try {
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      // ignore
    }
  };

  mediaRecorder.ondataavailable = (event) => {
    if (event?.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  mediaRecorder.onerror = (event) => {
    stopTracks();
    if (onError) {
      onError(
        event?.error || new Error("Microphone audio recording encountered an error.")
      );
    }
  };

  return {
    start() {
      chunks.length = 0;
      startedAt = Date.now();
      stopped = false;
      mediaRecorder.start(250);
      return Promise.resolve();
    },

    stop() {
      if (stopped || mediaRecorder.state === "inactive") {
        stopTracks();
        const actualMime = mediaRecorder.mimeType || preferredMimeType || "audio/webm";
        const blob = new Blob(chunks, { type: actualMime });
        return Promise.resolve({
          blob,
          mimeType: actualMime,
          durationMs: startedAt ? Math.max(0, Date.now() - startedAt) : 0,
        });
      }

      stopped = true;
      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          stopTracks();
          const actualMime =
            mediaRecorder.mimeType || preferredMimeType || "audio/webm";
          const blob = new Blob(chunks, { type: actualMime });
          resolve({
            blob,
            mimeType: actualMime,
            durationMs: startedAt ? Math.max(0, Date.now() - startedAt) : 0,
          });
        };

        mediaRecorder.onstop = finish;
        setTimeout(finish, 1000);

        try {
          if (typeof mediaRecorder.requestData === "function") {
            mediaRecorder.requestData();
          }
          mediaRecorder.stop();
        } catch {
          finish();
        }
      });
    },

    abort() {
      stopped = true;
      try {
        if (mediaRecorder.state !== "inactive") {
          mediaRecorder.stop();
        }
      } catch {
        // ignore
      }
      stopTracks();
      chunks.length = 0;
    },

    isGeminiRecorder: true,
  };
}

/**
 * Sends a recorded audio Blob to the server-side Gemini STT route (/api/speech/stt)
 * with automatic language detection and returns the verbatim transcript.
 */
export async function transcribeRecordedAudio({
  audioBlob,
  mimeType = "audio/webm",
  questionContext = "",
  jobTitle = "",
  timeoutMs = 35000,
} = {}) {
  if (!audioBlob || audioBlob.size === 0) {
    const err = new Error(
      "No audio was captured. Please check your microphone and record your answer again."
    );
    err.code = "empty_audio";
    throw err;
  }

  const formData = new FormData();
  const cleanMime = mimeType || audioBlob.type || "audio/webm";
  const ext = cleanMime.includes("wav")
    ? "wav"
    : cleanMime.includes("mp4") || cleanMime.includes("m4a")
    ? "m4a"
    : cleanMime.includes("ogg")
    ? "ogg"
    : cleanMime.includes("mp3") || cleanMime.includes("mpeg")
    ? "mp3"
    : "webm";

  formData.append("audio", audioBlob, `answer.${ext}`);
  formData.append("mimeType", cleanMime);
  if (questionContext) {
    formData.append("questionContext", String(questionContext));
  }
  if (jobTitle) {
    formData.append("jobTitle", String(jobTitle));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch("/api/speech/stt", {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err?.name === "AbortError" || err?.name === "TimeoutError";
    const wrapped = new Error(
      isTimeout
        ? "Transcription timed out. Please try again or edit your answer below."
        : "Could not transcribe your recording right now. Please check your connection and retry."
    );
    wrapped.code = isTimeout ? "timeout" : "network";
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data?.error || `Speech transcription failed (status ${res.status}).`
    );
    err.code = data?.code || "stt_error";
    err.status = res.status;
    throw err;
  }

  return {
    transcript: typeof data.transcript === "string" ? data.transcript.trim() : "",
    detectedLanguage: data.detectedLanguage || "auto",
    hasSpeech: Boolean(data.hasSpeech),
    hasUnclearSegments: Boolean(data.hasUnclearSegments),
    model: data.model || "",
    provider: data.provider || "gemini",
    mock: Boolean(data.mock),
  };
}

/**
 * Requests microphone permission from the candidate with a test stream
 * or checks already-granted permission to avoid redundant prompts/streams.
 */
export async function requestMicrophoneAccess({
  skipIfGranted = true,
  timeoutMs = 12000,
} = {}) {
  const support = checkBrowserAudioSupport();
  if (!support.supported) {
    const err = new Error(
      support.reason || "Audio recording is not supported in this browser."
    );
    err.code = support.insecureContext ? "insecure_context" : "unsupported";
    throw err;
  }

  // If permission query API is available and already granted, bypass getUserMedia to avoid redundant stream cycles
  if (
    skipIfGranted &&
    typeof navigator !== "undefined" &&
    navigator.permissions &&
    typeof navigator.permissions.query === "function"
  ) {
    try {
      const status = await navigator.permissions.query({ name: "microphone" });
      if (status && status.state === "granted") {
        return { granted: true, alreadyGranted: true };
      }
    } catch {
      // Some browsers (e.g., Firefox) don't support name: 'microphone' in permissions.query; ignore and proceed
    }
  }

  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const timeoutErr = new Error(
        "Microphone permission request timed out. Please check your browser prompt and retry."
      );
      timeoutErr.code = "timeout";
      timeoutErr.name = "TimeoutError";
      reject(timeoutErr);
    }, Math.max(3000, Number(timeoutMs) || 12000));
  });

  try {
    const getUserMediaPromise = navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const stream = await Promise.race([getUserMediaPromise, timeoutPromise]);
    if (timer) clearTimeout(timer);

    // Close tracks immediately after confirming permission
    try {
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      // ignore track stop errors
    }
    return { granted: true, alreadyGranted: false };
  } catch (err) {
    if (timer) clearTimeout(timer);

    let message =
      "Microphone access was denied. Please allow microphone permissions in your browser address bar to answer questions by voice.";
    let code = "permission_denied";

    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      message =
        "No microphone was found on your device. Please plug in or enable a microphone.";
      code = "device_not_found";
    } else if (
      err.name === "NotReadableError" ||
      err.name === "TrackStartError"
    ) {
      message =
        "Your microphone is currently in use by another application. Please close other applications and retry.";
      code = "device_in_use";
    } else if (err.name === "SecurityError") {
      message =
        "Microphone access is restricted by security policy. Please ensure this site is accessed over HTTPS or localhost.";
      code = "security_error";
    } else if (err.name === "TimeoutError" || err.code === "timeout") {
      message = err.message;
      code = "timeout";
    }

    const customErr = new Error(message);
    customErr.code = code;
    customErr.originalName = err.name;
    throw customErr;
  }
}

/**
 * Fallback speech recognizer using browser Web Speech API (only when explicitly triggered by user)
 */
export async function createSpeechRecognizer({
  onRecognizing,
  onRecognized,
  onError,
  onSessionStopped,
} = {}) {
  const SpeechRecognitionClass =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  if (!SpeechRecognitionClass) {
    throw new Error(
      "Your browser does not support built-in speech recognition. Please use Gemini STT or a modern Chrome/Edge browser."
    );
  }

  const recognition = new SpeechRecognitionClass();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = "en-IN";

  const accumulator = createTranscriptAccumulator();
  let isActive = false;
  let stopResolver = null;

  recognition.onresult = (event) => {
    const { liveText, finalizedText } = accumulator.processWebSpeechResults(
      event.results,
      event.resultIndex
    );

    if (onRecognizing) {
      onRecognizing(liveText);
    }
    if (finalizedText && onRecognized) {
      onRecognized(finalizedText);
    }
  };

  recognition.onerror = (event) => {
    if (event.error === "no-speech" || event.error === "aborted") return;
    if (onError) {
      onError(new Error(`Speech recognition error: ${event.error}`));
    }
  };

  recognition.onend = () => {
    if (isActive) {
      // Preserve completed segments and auto-restart if browser ended after a short pause
      accumulator.commitCurrentRun();
      try {
        recognition.start();
        return;
      } catch {
        isActive = false;
      }
    }

    const finalFlushed = accumulator.flushAll();
    if (stopResolver) {
      const resolve = stopResolver;
      stopResolver = null;
      resolve(finalFlushed);
    }
    if (onSessionStopped) {
      onSessionStopped(finalFlushed);
    }
  };

  return {
    start: () => {
      accumulator.reset();
      isActive = true;
      try {
        recognition.start();
        return Promise.resolve();
      } catch (err) {
        isActive = false;
        return Promise.reject(err);
      }
    },
    stop: () => {
      isActive = false;
      return new Promise((resolve) => {
        let settled = false;
        const finish = (text) => {
          if (settled) return;
          settled = true;
          stopResolver = null;
          resolve(text);
        };

        stopResolver = finish;
        // Safety timeout in case onend does not fire promptly
        setTimeout(() => {
          finish(accumulator.flushAll());
        }, 250);

        try {
          recognition.stop();
        } catch {
          finish(accumulator.flushAll());
        }
      });
    },
    abort: () => {
      isActive = false;
      stopResolver = null;
      try {
        recognition.abort();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Speaks text using the browser's built-in SpeechSynthesis API.
 */
export async function playSpokenText(text, { onStart, onEnd, onError } = {}) {
  if (!text) {
    if (onEnd) onEnd();
    return null;
  }

  if (typeof window === "undefined" || !window.speechSynthesis) {
    if (onEnd) onEnd();
    return null;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 1.0;

    let isStopped = false;
    let settled = false;
    let safetyTimer = null;

    const finishOnce = (err) => {
      if (isStopped || settled) return;
      settled = true;
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      if (err && onError) onError(err);
      if (onEnd) onEnd();
    };

    // Calculate maximum expected speaking time + 4s grace period to prevent hanging
    const maxSpeechDurationMs = Math.max(
      6000,
      Math.ceil((text.length / 15) * 1000) + 4000
    );
    safetyTimer = setTimeout(() => {
      if (!settled && !isStopped) {
        finishOnce(null);
      }
    }, maxSpeechDurationMs);

    utterance.onstart = () => {
      if (isStopped) return;
      if (onStart) onStart();
    };

    utterance.onend = () => {
      finishOnce(null);
    };

    utterance.onerror = (e) => {
      finishOnce(e);
    };

    window.speechSynthesis.speak(utterance);

    return {
      stop: () => {
        isStopped = true;
        settled = true;
        if (safetyTimer) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      },
    };
  } catch (err) {
    if (onError) onError(err);
    if (onEnd) onEnd();
    return null;
  }
}
