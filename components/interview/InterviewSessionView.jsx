"use client";

import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  clearActiveInterviewSessionPointer,
  clearInterviewSession,
  getInterviewSession,
  updateInterviewSession,
} from "@/lib/interviewSession";
import {
  getExtractedResumeText,
  getSharedJobContext,
} from "@/lib/resumeSession";
import {
  isSubstantiveAnswer,
  summarizeTranscript,
} from "@/lib/interviewAi";
import {
  checkBrowserAudioSupport,
  requestMicrophoneAccess,
  createGeminiAudioRecorder,
  transcribeRecordedAudio,
  createSpeechRecognizer,
  playSpokenText,
} from "@/lib/speechClient";
import CameraPreview from "@/components/interview/CameraPreview";
import InterviewResultsView from "@/components/interview/InterviewResultsView";

function subscribeNoop() {
  return () => {};
}

function useIsClient() {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

export default function InterviewSessionView() {
  const isClient = useIsClient();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId") || "";
  const requestedTab = searchParams.get("tab") || "";

  if (!isClient) {
    return (
      <div className="flex min-h-[400px] items-center justify-center rounded-xl border border-slate-200 bg-white p-8">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600">Loading interview session...</p>
        </div>
      </div>
    );
  }

  // Keying by sessionId guarantees a fresh component instance and fresh state
  // whenever a new interview session is started.
  return (
    <InterviewSessionInner
      key={sessionId || "missing-session"}
      sessionId={sessionId}
      requestedTab={requestedTab}
    />
  );
}

function InterviewSessionInner({ sessionId, requestedTab = "" }) {
  // Strictly load only the session matching the explicit sessionId URL parameter.
  // Never fall back to a previous session or global setup config if sessionId is missing/invalid.
  const [sessionData] = useState(() => {
    if (!sessionId) return null;
    const session = getInterviewSession(sessionId);
    if (!session || session.id !== sessionId) return null;
    return session;
  });

  // Status: "ready" | "preparing" | "speaking" | "listening" | "processing" | "completed" | "results"
  const [sessionStatus, setSessionStatus] = useState(() => {
    if (!sessionData || sessionData.id !== sessionId) return "ready";
    const hasOwnEval =
      sessionData.status === "completed" &&
      Boolean(sessionData.evaluation) &&
      (!sessionData.evaluation.sessionId ||
        sessionData.evaluation.sessionId === sessionId);
    if (hasOwnEval || sessionData.status === "completed") return "results";
    return "ready";
  });
  const [statusMessage, setStatusMessage] = useState(
    "Ready to start your voice interview"
  );

  // Microphone permission & browser support
  const [micPermission, setMicPermission] = useState(() => {
    const s = checkBrowserAudioSupport();
    return s.supported ? "unknown" : "unsupported";
  });
  const [micErrorMessage, setMicErrorMessage] = useState(() => {
    const s = checkBrowserAudioSupport();
    return s.supported ? "" : s.reason;
  });

  // Interview state initialized strictly from this session's saved data
  const [currentQuestion, setCurrentQuestion] = useState(
    () => sessionData?.currentQuestion || ""
  );
  const [currentQuestionNumber, setCurrentQuestionNumber] = useState(
    () => Number(sessionData?.currentQuestionNumber) || 1
  );
  const [totalTargetQuestions] = useState(
    () => Number(sessionData?.config?.questionCount) || 5
  );
  const [isFollowUp, setIsFollowUp] = useState(() =>
    Boolean(sessionData?.isFollowUp)
  );
  const [focusArea, setFocusArea] = useState(
    () => sessionData?.focusArea || ""
  );
  const [transcript, setTranscript] = useState(() =>
    Array.isArray(sessionData?.transcript) ? sessionData.transcript : []
  );

  // Speech Recognition & Gemini STT state
  const [liveTranscript, setLiveTranscript] = useState("");
  const [isAudioSpeaking, setIsAudioSpeaking] = useState(false);
  const [sttMode, setSttMode] = useState("gemini"); // "gemini" (default) | "browser" (explicit fallback)
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [hasRetryableAudio, setHasRetryableAudio] = useState(false);
  const [detectedSpeechLang, setDetectedSpeechLang] = useState("");
  const [hasUnclearSpeech, setHasUnclearSpeech] = useState(false);
  const [sttError, setSttError] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  // Evaluation & Results state (strictly scoped to this sessionId)
  const [evaluation, setEvaluation] = useState(() => {
    if (
      sessionData?.id === sessionId &&
      sessionData?.status === "completed" &&
      sessionData?.evaluation &&
      (!sessionData.evaluation.sessionId ||
        sessionData.evaluation.sessionId === sessionId)
    ) {
      return sessionData.evaluation;
    }
    return null;
  });
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isEndingInterview, setIsEndingInterview] = useState(false);
  const [evalError, setEvalError] = useState("");
  const [emptyTranscriptNotice, setEmptyTranscriptNotice] = useState("");
  const [isStartingInterview, setIsStartingInterview] = useState(false);

  // UI toggles
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [errorNotice, setErrorNotice] = useState("");

  // Active instances & concurrency guard refs
  const recognizerRef = useRef(null);
  const audioRecorderRef = useRef(null);
  const lastAudioBlobRef = useRef(null);
  const lastAudioMimeRef = useRef("audio/webm");
  const recordingTimerRef = useRef(null);
  const activeSpeakerRef = useRef(null);
  const latestTranscriptRef = useRef("");
  const sessionConfigRef = useRef(sessionData?.config || null);
  const startListeningRef = useRef(null);
  const isStartingFlowRef = useRef(false);
  const isSubmittingTurnRef = useRef(false);
  const isTranscribingRef = useRef(false);
  const isEvaluatingRef = useRef(false);
  const isEndingRef = useRef(false);
  const activeTranscriptionPromiseRef = useRef(null);
  const turnAbortControllerRef = useRef(null);
  const sttModeRef = useRef(sttMode);
  const currentQuestionRef = useRef(currentQuestion);

  useEffect(() => {
    sttModeRef.current = sttMode;
  }, [sttMode]);

  useEffect(() => {
    currentQuestionRef.current = currentQuestion;
  }, [currentQuestion]);

  // Passively detect existing microphone permission on mount
  useEffect(() => {
    let permStatus = null;
    let cancelled = false;

    if (
      typeof navigator !== "undefined" &&
      navigator.permissions &&
      typeof navigator.permissions.query === "function"
    ) {
      navigator.permissions
        .query({ name: "microphone" })
        .then((status) => {
          if (cancelled || !status) return;
          permStatus = status;
          if (status.state === "granted") {
            setMicPermission("granted");
          } else if (status.state === "denied") {
            setMicPermission("denied");
          }
          status.onchange = () => {
            if (cancelled) return;
            if (status.state === "granted") {
              setMicPermission("granted");
              setMicErrorMessage("");
            } else if (status.state === "denied") {
              setMicPermission("denied");
            } else {
              setMicPermission("prompt");
            }
          };
        })
        .catch(() => {
          // ignore if permission query is not supported for microphone in this browser
        });
    }

    return () => {
      cancelled = true;
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, []);

  const clearRecordingTimer = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }, []);

  const stopActiveCapture = useCallback(() => {
    clearRecordingTimer();
    setIsRecordingAudio(false);
    if (audioRecorderRef.current) {
      audioRecorderRef.current.abort();
      audioRecorderRef.current = null;
    }
    if (recognizerRef.current) {
      recognizerRef.current.abort();
      recognizerRef.current = null;
    }
  }, [clearRecordingTimer]);

  const runGeminiTranscriptionOnBlob = useCallback(
    async (
      blob,
      mimeType,
      { appendToExisting = false, silentOnNoSpeech = false } = {}
    ) => {
      if (!blob || blob.size === 0) {
        if (!silentOnNoSpeech) {
          setSttError(
            "No audio was captured. Please record again or type your answer below."
          );
        }
        return latestTranscriptRef.current;
      }

      isTranscribingRef.current = true;
      setIsTranscribingAudio(true);
      if (!silentOnNoSpeech) {
        setSttError("");
        setStatusMessage("Transcribing your answer...");
      }

      const task = (async () => {
        try {
          const result = await transcribeRecordedAudio({
            audioBlob: blob,
            mimeType: mimeType || blob.type || "audio/webm",
            questionContext: currentQuestionRef.current || "",
            jobTitle: sessionConfigRef.current?.jobTitle || "",
          });

          const segmentText = (result.transcript || "").trim();
          if (!result.hasSpeech || !segmentText) {
            if (!silentOnNoSpeech) {
              setSttError(
                "No clear speech was detected. Please record again or edit your answer below."
              );
              setStatusMessage("Review or re-record your answer.");
            }
            return latestTranscriptRef.current;
          }

          setDetectedSpeechLang(result.detectedLanguage || "");
          const prevText = appendToExisting ? latestTranscriptRef.current.trim() : "";
          const combined = prevText ? `${prevText} ${segmentText}` : segmentText;
          const unclearDetected =
            Boolean(result.hasUnclearSegments) ||
            /\[(?:\s*unclear[^\]]*|\?[^\]]+\?)\]/i.test(combined);
          setHasUnclearSpeech(unclearDetected);

          setLiveTranscript(combined);
          latestTranscriptRef.current = combined;
          if (!silentOnNoSpeech) {
            setStatusMessage("Transcript ready.");
          }
          return combined;
        } catch (err) {
          console.warn("Speech transcription notice:", err?.message);
          if (!silentOnNoSpeech) {
            setSttError(
              err?.message ||
                "Could not transcribe your recording. Please try again or edit your answer below."
            );
            setStatusMessage("Transcription encountered an issue.");
          }
          return latestTranscriptRef.current;
        } finally {
          setIsTranscribingAudio(false);
          isTranscribingRef.current = false;
          activeTranscriptionPromiseRef.current = null;
        }
      })();

      activeTranscriptionPromiseRef.current = task;
      return await task;
    },
    []
  );

  // Start capturing candidate answer (Gemini record-then-transcribe by default, or Browser fallback if explicitly selected)
  const startListeningForAnswer = useCallback(
    async ({ preserveExistingText = false, modeOverride = "" } = {}) => {
      if (isEndingRef.current || isEvaluatingRef.current) return;
      stopActiveCapture();

      const activeMode = modeOverride || sttModeRef.current;
      setSessionStatus("listening");
      setErrorNotice("");
      setSttError("");

      if (!preserveExistingText) {
        setLiveTranscript("");
        latestTranscriptRef.current = "";
        setDetectedSpeechLang("");
        setHasUnclearSpeech(false);
        lastAudioBlobRef.current = null;
        setHasRetryableAudio(false);
      }

      if (activeMode === "browser") {
        setStatusMessage("Listening... Speak your answer now.");
        try {
          const recognizer = await createSpeechRecognizer({
            onRecognizing: (text) => {
              if (isEndingRef.current || isEvaluatingRef.current) return;
              setLiveTranscript(text);
              latestTranscriptRef.current = text;
            },
            onRecognized: (text) => {
              if (isEndingRef.current || isEvaluatingRef.current) return;
              setLiveTranscript(text);
              latestTranscriptRef.current = text;
            },
            onError: (err) => {
              console.warn("Recognizer notice:", err?.message);
            },
            onSessionStopped: () => {},
          });

          if (isEndingRef.current || isEvaluatingRef.current) {
            recognizer.abort();
            return;
          }
          recognizerRef.current = recognizer;
          setIsRecordingAudio(true);
          await recognizer.start();
        } catch (err) {
          setIsRecordingAudio(false);
          if (!isEndingRef.current && !isEvaluatingRef.current) {
            setErrorNotice(
              err.message ||
                "Browser speech recognition failed to start. Switch to AI transcription or type your answer."
            );
          }
        }
        return;
      }

      // Default: record-then-transcribe flow
      setStatusMessage("Listening...");
      try {
        const recorder = await createGeminiAudioRecorder({
          onError: (err) => {
            setIsRecordingAudio(false);
            clearRecordingTimer();
            if (!isEndingRef.current && !isEvaluatingRef.current) {
              setSttError(
                err?.message || "Microphone recording interrupted. Please try again."
              );
            }
          },
        });
        if (isEndingRef.current || isEvaluatingRef.current) {
          recorder.abort();
          return;
        }
        audioRecorderRef.current = recorder;
        await recorder.start();
        setIsRecordingAudio(true);
        setRecordingSeconds(0);
        recordingTimerRef.current = setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);
      } catch (err) {
        setIsRecordingAudio(false);
        clearRecordingTimer();
        if (!isEndingRef.current && !isEvaluatingRef.current) {
          setErrorNotice(
            err?.message ||
              "Could not start microphone recording. Please verify microphone permissions."
          );
        }
      }
    },
    [clearRecordingTimer, stopActiveCapture]
  );

  // Stop active audio recording and transcribe
  const handleStopAndTranscribe = useCallback(async () => {
    if (
      !audioRecorderRef.current ||
      isTranscribingRef.current ||
      isEndingRef.current ||
      isEvaluatingRef.current
    ) {
      return;
    }

    clearRecordingTimer();
    setIsRecordingAudio(false);
    const recorder = audioRecorderRef.current;
    audioRecorderRef.current = null;

    const appendToExisting = Boolean(latestTranscriptRef.current.trim());

    try {
      const { blob, mimeType } = await recorder.stop();
      if (isEndingRef.current || isEvaluatingRef.current) return;
      lastAudioBlobRef.current = blob;
      lastAudioMimeRef.current = mimeType || "audio/webm";
      setHasRetryableAudio(Boolean(blob && blob.size > 0));
      await runGeminiTranscriptionOnBlob(blob, mimeType, {
        appendToExisting,
      });
    } catch (err) {
      if (!isEndingRef.current && !isEvaluatingRef.current) {
        setSttError(
          err?.message || "Failed to finalize audio recording. Please try again."
        );
      }
    }
  }, [clearRecordingTimer, runGeminiTranscriptionOnBlob]);

  // Retry transcription using the already-recorded audio blob in memory
  const handleRetryGeminiTranscription = useCallback(async () => {
    if (
      !lastAudioBlobRef.current ||
      isTranscribingRef.current ||
      isEndingRef.current ||
      isEvaluatingRef.current
    ) {
      return;
    }
    await runGeminiTranscriptionOnBlob(
      lastAudioBlobRef.current,
      lastAudioMimeRef.current,
      { appendToExisting: false }
    );
  }, [runGeminiTranscriptionOnBlob]);

  // Explicitly switch between AI STT and Browser Speech API fallback
  const handleSwitchSttMode = useCallback(
    async (nextMode) => {
      if (
        nextMode === sttModeRef.current ||
        isEndingRef.current ||
        isEvaluatingRef.current
      ) {
        return;
      }
      stopActiveCapture();
      setSttMode(nextMode);
      sttModeRef.current = nextMode;
      setSttError("");
      setErrorNotice("");
      if (sessionStatus === "listening") {
        await startListeningForAnswer({
          preserveExistingText: Boolean(latestTranscriptRef.current.trim()),
          modeOverride: nextMode,
        });
      }
    },
    [sessionStatus, startListeningForAnswer, stopActiveCapture]
  );

  useEffect(() => {
    startListeningRef.current = startListeningForAnswer;
  }, [startListeningForAnswer]);

  // Handle Question Asking & Speech Synthesis
  const askQuestion = useCallback(
    async (questionText, questionNum, isFollowUpQ = false, area = "") => {
      if (isEndingRef.current || isEvaluatingRef.current) return;
      stopActiveCapture();
      setCurrentQuestion(questionText);
      setCurrentQuestionNumber(questionNum);
      setIsFollowUp(isFollowUpQ);
      setFocusArea(area);
      setLiveTranscript("");
      setDetectedSpeechLang("");
      setSttError("");
      setEmptyTranscriptNotice("");
      latestTranscriptRef.current = "";
      lastAudioBlobRef.current = null;
      setHasRetryableAudio(false);

      if (sessionId) {
        updateInterviewSession(sessionId, {
          currentQuestion: questionText,
          currentQuestionNumber: questionNum,
          isFollowUp: isFollowUpQ,
          focusArea: area,
          status: "active",
        });
      }

      setSessionStatus("speaking");
      setStatusMessage("Interviewer is speaking...");
      setIsAudioSpeaking(true);

      try {
        const speaker = await playSpokenText(questionText, {
          onStart: () => {
            if (!isEndingRef.current && !isEvaluatingRef.current) {
              setIsAudioSpeaking(true);
            }
          },
          onEnd: () => {
            setIsAudioSpeaking(false);
            if (isEndingRef.current || isEvaluatingRef.current) return;
            if (startListeningRef.current) startListeningRef.current();
          },
          onError: () => {
            setIsAudioSpeaking(false);
            if (isEndingRef.current || isEvaluatingRef.current) return;
            if (startListeningRef.current) startListeningRef.current();
          },
        });
        activeSpeakerRef.current = speaker;
      } catch (err) {
        console.warn("TTS error, starting listening directly:", err);
        setIsAudioSpeaking(false);
        if (isEndingRef.current || isEvaluatingRef.current) return;
        if (startListeningRef.current) startListeningRef.current();
      }
    },
    [sessionId, stopActiveCapture]
  );

  // Cleanup audio & speech recognition instances on unmount
  useEffect(() => {
    // Reset flag on mount so React Strict Mode (mount -> cleanup -> mount) does not leave ending flag stuck
    isEndingRef.current = false;
    return () => {
      isEndingRef.current = true;
      isStartingFlowRef.current = false;
      stopActiveCapture();
      if (turnAbortControllerRef.current) {
        turnAbortControllerRef.current.abort();
        turnAbortControllerRef.current = null;
      }
      if (activeSpeakerRef.current) {
        activeSpeakerRef.current.stop();
        activeSpeakerRef.current = null;
      }
    };
  }, [stopActiveCapture]);

  // Conclude interview and trigger evaluation on a single click
  const handleCompleteInterview = async (
    providedTranscript = transcript,
    { flushLiveAnswer = false } = {}
  ) => {
    if (isEvaluatingRef.current || isEndingRef.current) return;

    // Lock synchronously on first line to prevent duplicate evaluation calls from rapid clicks
    isEndingRef.current = true;
    isEvaluatingRef.current = true;
    isSubmittingTurnRef.current = false;
    isStartingFlowRef.current = false;

    if (turnAbortControllerRef.current) {
      turnAbortControllerRef.current.abort();
      turnAbortControllerRef.current = null;
    }

    if (activeSpeakerRef.current) {
      activeSpeakerRef.current.stop();
      activeSpeakerRef.current = null;
    }
    setIsAudioSpeaking(false);

    clearRecordingTimer();
    setIsRecordingAudio(false);
    setIsEndingInterview(true);
    setEmptyTranscriptNotice("");
    setEvalError("");
    setErrorNotice("");
    setSttError("");
    setSessionStatus("completed");
    setStatusMessage("Ending interview...");

    let capturedFromActiveMic = "";
    try {
      if (audioRecorderRef.current) {
        const recorder = audioRecorderRef.current;
        audioRecorderRef.current = null;
        try {
          const { blob, mimeType } = await recorder.stop();
          if (flushLiveAnswer && blob && blob.size > 0) {
            setStatusMessage("Transcribing your answer...");
            const transcribed = await runGeminiTranscriptionOnBlob(
              blob,
              mimeType,
              {
                appendToExisting: Boolean(latestTranscriptRef.current.trim()),
                silentOnNoSpeech: true,
              }
            );
            if (transcribed && transcribed.trim()) {
              capturedFromActiveMic = transcribed.trim();
            }
          }
        } catch {
          // ignore
        }
      } else if (activeTranscriptionPromiseRef.current) {
        setStatusMessage("Transcribing your answer...");
        try {
          const pendingText = await activeTranscriptionPromiseRef.current;
          if (pendingText && pendingText.trim()) {
            capturedFromActiveMic = pendingText.trim();
          }
        } catch {
          // ignore
        }
      }

      if (recognizerRef.current) {
        const recognizer = recognizerRef.current;
        recognizerRef.current = null;
        try {
          const stoppedText = await recognizer.stop();
          if (stoppedText && stoppedText.trim()) {
            capturedFromActiveMic = stoppedText.trim();
          }
        } catch {
          // ignore
        }
      }

      let workingTranscript = Array.isArray(providedTranscript)
        ? [...providedTranscript]
        : [];

      // If user ended early while speaking or reviewing an unsubmitted answer, preserve that answer
      if (flushLiveAnswer && currentQuestion) {
        const pendingAnswer = (
          capturedFromActiveMic ||
          latestTranscriptRef.current ||
          liveTranscript ||
          ""
        ).trim();

        if (isSubstantiveAnswer(pendingAnswer)) {
          const alreadyRecorded = workingTranscript.some(
            (t) =>
              t.question === currentQuestion &&
              t.questionNumber === currentQuestionNumber &&
              Boolean(t.isFollowUp) === Boolean(isFollowUp)
          );
          if (!alreadyRecorded) {
            workingTranscript = [
              ...workingTranscript,
              {
                question: currentQuestion,
                answer: pendingAnswer,
                questionNumber: currentQuestionNumber,
                isFollowUp,
                timestamp: new Date().toISOString(),
              },
            ];
            setTranscript(workingTranscript);
            if (sessionId) {
              updateInterviewSession(sessionId, { transcript: workingTranscript });
            }
          }
        }
      }

      const summary = summarizeTranscript(workingTranscript, totalTargetQuestions);
      if (summary.evaluatedAnswersCount === 0) {
        setEmptyTranscriptNotice(
          "No answers were recorded during this interview, so an evaluation report was not generated."
        );
        setStatusMessage("Interview ended.");
        return;
      }

      setIsEvaluating(true);
      setStatusMessage("Preparing your evaluation...");

      const progressTimer1 = setTimeout(() => {
        setStatusMessage(
          "Evaluating your answers across 6 core competency categories..."
        );
      }, 4000);

      const progressTimer2 = setTimeout(() => {
        setStatusMessage(
          "Finalizing scores, strengths, and personalized recommendations..."
        );
      }, 14000);

      const config = sessionConfigRef.current || {};
      const resumeId = config.resumeId;
      const resumeText =
        config.resumeText || (resumeId ? getExtractedResumeText(resumeId) : "");
      const sharedJob = getSharedJobContext(resumeId);

      try {
        const res = await fetch("/api/interview/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            jobTitle: config.jobTitle,
            companyName: config.companyName || sharedJob?.companyName,
            jobDescription: config.jobDescription || sharedJob?.jobDescription,
            resumeText,
            experienceLevel: config.experienceLevel,
            difficulty: config.difficulty,
            interviewType: config.interviewType,
            questionCount: totalTargetQuestions,
            transcript: summary.dedupedTurns,
          }),
        });

        clearTimeout(progressTimer1);
        clearTimeout(progressTimer2);

        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data?.evaluation) {
          const message =
            data?.error || `Evaluation request failed (status ${res.status}).`;
          console.warn("Evaluation generation notice:", message);
          setEvalError(message);
          setSessionStatus("completed");
          setStatusMessage("Evaluation paused. Your transcript is saved.");
          return;
        }

        const evalWithSession = {
          ...data.evaluation,
          sessionId,
        };

        setTranscript(summary.dedupedTurns);
        setEvaluation(evalWithSession);
        setSessionStatus("results");
        setStatusMessage("Evaluation complete.");

        if (sessionId) {
          updateInterviewSession(sessionId, {
            transcript: summary.dedupedTurns,
            evaluation: evalWithSession,
            status: "completed",
            completedAt: new Date().toISOString(),
          });
        }
      } finally {
        clearTimeout(progressTimer1);
        clearTimeout(progressTimer2);
      }
    } catch (err) {
      console.warn(
        "Evaluation generation network notice:",
        err?.message || "Failed to reach evaluation endpoint"
      );
      setEvalError(
        err?.message ||
          "Could not generate your evaluation right now. Your transcript is saved and you can retry below."
      );
      setSessionStatus("completed");
    } finally {
      setIsEvaluating(false);
      setIsEndingInterview(false);
      isEvaluatingRef.current = false;
      isEndingRef.current = false;
    }
  };

  // Submit Answer for current turn
  const handleSubmitAnswer = async () => {
    if (
      sessionStatus !== "listening" ||
      isSubmittingTurnRef.current ||
      isTranscribingRef.current ||
      isEndingRef.current ||
      isEvaluatingRef.current
    ) {
      return;
    }

    // If user is still recording and clicks Submit directly, stop and transcribe first
    if (audioRecorderRef.current) {
      await handleStopAndTranscribe();
      return;
    }

    isSubmittingTurnRef.current = true;
    clearRecordingTimer();
    setIsRecordingAudio(false);

    setSessionStatus("processing");
    setStatusMessage("Processing your answer...");
    setEmptyTranscriptNotice("");
    setSttError("");
    setErrorNotice("");

    let candidateAnswer = (latestTranscriptRef.current || liveTranscript || "").trim();
    if (recognizerRef.current) {
      try {
        const finalRecorded = await recognizerRef.current.stop();
        if (
          finalRecorded &&
          finalRecorded.trim().length >= candidateAnswer.length
        ) {
          candidateAnswer = finalRecorded.trim();
        }
      } catch {
        // ignore
      }
      recognizerRef.current = null;
    }

    if (isEndingRef.current || isEvaluatingRef.current) {
      isSubmittingTurnRef.current = false;
      return;
    }

    if (!candidateAnswer) {
      candidateAnswer = "[Silence / Unintelligible response]";
    }

    const previousTranscript = transcript;
    const newTurn = {
      question: currentQuestion,
      answer: candidateAnswer,
      questionNumber: currentQuestionNumber,
      isFollowUp,
      timestamp: new Date().toISOString(),
    };

    const updatedTranscript = [...previousTranscript, newTurn];
    setTranscript(updatedTranscript);

    if (sessionId) {
      updateInterviewSession(sessionId, { transcript: updatedTranscript });
    }

    const controller = new AbortController();
    turnAbortControllerRef.current = controller;

    try {
      const config = sessionConfigRef.current || {};
      const resumeId = config.resumeId;
      const resumeText =
        config.resumeText || (resumeId ? getExtractedResumeText(resumeId) : "");
      const sharedJob = getSharedJobContext(resumeId);

      const res = await fetch("/api/interview/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          jobTitle: config.jobTitle,
          companyName: config.companyName || sharedJob?.companyName,
          jobDescription: config.jobDescription || sharedJob?.jobDescription,
          resumeText,
          experienceLevel: config.experienceLevel,
          difficulty: config.difficulty,
          interviewType: config.interviewType,
          questionCount: totalTargetQuestions,
          currentQuestion,
          currentAnswer: candidateAnswer,
          history: updatedTranscript,
          mainQuestionsAsked: currentQuestionNumber,
          isCurrentFollowUp: isFollowUp,
        }),
      });

      if (isEndingRef.current || isEvaluatingRef.current) {
        isSubmittingTurnRef.current = false;
        return;
      }

      const turnResult = await res.json().catch(() => ({}));

      if (!res.ok || !turnResult?.spokenText) {
        const message =
          turnResult?.error ||
          "Could not process your answer. Please try again.";
        console.warn("Turn evaluation notice:", message);
        isSubmittingTurnRef.current = false;
        setTranscript(previousTranscript);
        if (sessionId) {
          updateInterviewSession(sessionId, { transcript: previousTranscript });
        }
        setSessionStatus("listening");
        setStatusMessage("Ready to submit your answer");
        setErrorNotice(message);
        return;
      }

      if (turnResult.isComplete) {
        isSubmittingTurnRef.current = false;
        await handleCompleteInterview(updatedTranscript);
      } else {
        const nextIsFollowUp = Boolean(turnResult.isFollowUp);
        // Follow-ups never inflate main question count
        const nextQNum = nextIsFollowUp
          ? currentQuestionNumber
          : currentQuestionNumber + 1;
        const nextQText = turnResult.spokenText;
        isSubmittingTurnRef.current = false;
        await askQuestion(
          nextQText,
          nextQNum,
          nextIsFollowUp,
          turnResult.focusArea || ""
        );
      }
    } catch (err) {
      if (err?.name === "AbortError" || isEndingRef.current || isEvaluatingRef.current) {
        isSubmittingTurnRef.current = false;
        return;
      }
      console.warn(
        "Turn handling network notice:",
        err?.message || "Failed to reach turn endpoint"
      );
      isSubmittingTurnRef.current = false;
      setTranscript(previousTranscript);
      if (sessionId) {
        updateInterviewSession(sessionId, { transcript: previousTranscript });
      }
      setSessionStatus("listening");
      setStatusMessage("Ready to submit your answer");
      setErrorNotice(
        err?.message ||
          "Could not process your answer. Please try again."
      );
    } finally {
      if (turnAbortControllerRef.current === controller) {
        turnAbortControllerRef.current = null;
      }
    }
  };

  // Start (or resume after browser refresh) the interview flow
  const handleStartInterviewFlow = async () => {
    if (
      isStartingFlowRef.current ||
      isStartingInterview ||
      isEvaluatingRef.current
    ) {
      return;
    }

    // Explicitly reset ending ref in case Strict Mode or previous unmount cycle set it
    isEndingRef.current = false;
    isStartingFlowRef.current = true;
    setIsStartingInterview(true);

    setErrorNotice("");
    setMicErrorMessage("");
    setEmptyTranscriptNotice("");

    try {
      try {
        await requestMicrophoneAccess({
          skipIfGranted: micPermission === "granted",
        });
        if (isEndingRef.current || isEvaluatingRef.current) {
          return;
        }
        setMicPermission("granted");
      } catch (err) {
        if (isEndingRef.current || isEvaluatingRef.current) {
          return;
        }
        const isUnsupported =
          err.code === "device_not_found" ||
          err.code === "unsupported" ||
          err.code === "insecure_context";
        setMicPermission(isUnsupported ? "unsupported" : "denied");
        setMicErrorMessage(err.message);
        setSessionStatus("ready");
        return;
      }

      // If resuming a refreshed in-progress session that already has an active question
      if (currentQuestion) {
        await askQuestion(
          currentQuestion,
          currentQuestionNumber,
          isFollowUp,
          focusArea
        );
        return;
      }

      setSessionStatus("preparing");
      setStatusMessage("Preparing your first question...");

      const config = sessionConfigRef.current || {};
      const resumeId = config.resumeId;
      const resumeText =
        config.resumeText || (resumeId ? getExtractedResumeText(resumeId) : "");
      const sharedJob = getSharedJobContext(resumeId);

      const controller = new AbortController();
      turnAbortControllerRef.current = controller;

      try {
        const res = await fetch("/api/interview/question", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            jobTitle: config.jobTitle,
            companyName: config.companyName || sharedJob?.companyName,
            jobDescription: config.jobDescription || sharedJob?.jobDescription,
            resumeText,
            experienceLevel: config.experienceLevel,
            difficulty: config.difficulty,
            interviewType: config.interviewType,
            questionCount: totalTargetQuestions,
            history: transcript,
          }),
        });

        if (isEndingRef.current || isEvaluatingRef.current) {
          return;
        }

        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data?.question) {
          const message =
            data?.error ||
            `Failed to generate opening question (status ${res.status}). Please try again.`;
          console.warn("Opening question notice:", message);
          setSessionStatus("ready");
          setStatusMessage("Ready to start your interview");
          setErrorNotice(message);
          return;
        }

        await askQuestion(
          data.question,
          data.questionNumber || transcript.length + 1,
          false,
          data.focusArea
        );
      } catch (err) {
        if (
          err?.name === "AbortError" ||
          isEndingRef.current ||
          isEvaluatingRef.current
        ) {
          return;
        }
        console.warn(
          "Opening question network notice:",
          err?.message || "Failed to reach question endpoint"
        );
        setSessionStatus("ready");
        setStatusMessage("Ready to start your interview");
        setErrorNotice(
          err?.message ||
            "Could not generate your opening interview question. Please try again."
        );
      } finally {
        if (turnAbortControllerRef.current === controller) {
          turnAbortControllerRef.current = null;
        }
      }
    } finally {
      isStartingFlowRef.current = false;
      setIsStartingInterview(false);
    }
  };

  // Replay question audio
  const handleReplayQuestion = () => {
    if (!currentQuestion) return;
    stopActiveCapture();
    askQuestion(currentQuestion, currentQuestionNumber, isFollowUp, focusArea);
  };

  const handleExitToSetup = useCallback(() => {
    // If the interview has not started yet (no question asked and no answers), clean up unstarted session
    if (
      sessionStatus === "ready" &&
      transcript.length === 0 &&
      !currentQuestion
    ) {
      clearInterviewSession(sessionId);
      clearActiveInterviewSessionPointer();
    }
  }, [sessionId, sessionStatus, transcript.length, currentQuestion]);

  if (!sessionId || !sessionData || sessionData.id !== sessionId) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
        </div>
        <h2 className="text-base font-bold text-slate-900">
          No Active Interview Session Found
        </h2>
        <p className="max-w-md text-xs text-slate-600">
          {sessionId
            ? "The requested interview session could not be loaded or has expired. Please configure a new interview session on the setup screen."
            : "Please configure your target role and interview settings on the setup screen before starting your voice interview."}
        </p>
        <Link
          href="/interview-practice"
          onClick={handleExitToSetup}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
        >
          Go to Interview Setup
        </Link>
      </div>
    );
  }

  // View: Evaluation Results (when this session has completed status or results)
  if (
    (sessionStatus === "results" || sessionData?.status === "completed") &&
    sessionData?.id === sessionId &&
    (!evaluation || !evaluation.sessionId || evaluation.sessionId === sessionId)
  ) {
    return (
      <InterviewResultsView
        evaluation={evaluation}
        transcript={transcript}
        sessionConfig={sessionData?.config || {}}
        initialTab={
          requestedTab === "transcript" || !evaluation ? "transcript" : "overview"
        }
      />
    );
  }

  const config = sessionData?.config || {};
  const mainQuestionsCompletedSoFar = summarizeTranscript(
    transcript,
    totalTargetQuestions
  ).mainQuestionsAnswered;

  return (
    <div className="space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/interview-practice"
              onClick={handleExitToSetup}
              className="text-xs font-medium text-slate-500 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
            >
              &larr; Exit to Setup
            </Link>
            <span className="text-slate-300">/</span>
            <span className="text-xs font-semibold text-indigo-700">
              Live Voice Session
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {config.jobTitle || "Software Engineer"} Mock Interview
          </h1>
        </div>

        {/* Status Badge & Actions */}
        <div className="flex items-center gap-3">
          {sessionStatus !== "ready" && sessionStatus !== "completed" && (
            <button
              type="button"
              disabled={isEndingInterview || isEvaluating}
              onClick={() =>
                handleCompleteInterview(transcript, { flushLiveAnswer: true })
              }
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isEndingInterview || isEvaluating
                ? "Ending Interview..."
                : "End Interview"}
            </button>
          )}

          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 shadow-xs">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                sessionStatus === "listening"
                  ? "animate-pulse bg-emerald-500"
                  : sessionStatus === "speaking"
                  ? "animate-pulse bg-indigo-500"
                  : sessionStatus === "processing" || sessionStatus === "preparing"
                  ? "animate-spin bg-amber-500"
                  : "bg-slate-400"
              }`}
            />
            <span className="text-xs font-semibold capitalize text-slate-700">
              {sessionStatus === "ready"
                ? "Ready"
                : sessionStatus === "speaking"
                ? "Interviewer Speaking"
                : sessionStatus === "listening"
                ? "Listening"
                : sessionStatus === "processing"
                ? "Processing"
                : sessionStatus === "completed"
                ? isEvaluating || isEndingInterview
                  ? "Ending Interview"
                  : "Completed"
                : "Active"}
            </span>
          </div>
        </div>
      </div>

      {/* Overview Metadata Chips */}
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 shadow-2xs">
          Role: <strong className="text-slate-900">{config.jobTitle || "Software Engineer"}</strong>
        </span>
        {config.companyName && (
          <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 shadow-2xs">
            Company: <strong className="text-slate-900">{config.companyName}</strong>
          </span>
        )}
        <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 shadow-2xs">
          Level: <strong className="text-slate-900">{config.experienceLevel || "Fresher / Entry Level"}</strong>
        </span>
        <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 shadow-2xs">
          Type: <strong className="text-slate-900">{config.interviewType || "Mixed"}</strong>
        </span>
        <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 shadow-2xs">
          Difficulty: <strong className="text-slate-900">{config.difficulty || "Medium"}</strong>
        </span>
        <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 shadow-2xs">
          Target Questions: <strong className="text-slate-900">~{totalTargetQuestions}</strong>
        </span>
        {config.fileName && (
          <span className="rounded-md border border-indigo-200 bg-indigo-50/50 px-2.5 py-1 font-medium text-indigo-700 shadow-2xs">
            Resume: <strong className="text-indigo-900">{config.fileName}</strong>
          </span>
        )}
      </div>

      {/* Main Interactive Stage */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Column: Interview Flow (2 cols) */}
        <div className="space-y-6 lg:col-span-2">
          {/* INITIAL / PREPARING STATE: Ready to start or preparing first question */}
          {(sessionStatus === "ready" ||
            (sessionStatus === "preparing" && !currentQuestion)) && (
            <div className="rounded-2xl border border-indigo-100 bg-gradient-to-b from-indigo-50/40 via-white to-white p-6 sm:p-8 shadow-xs space-y-6">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-0.5 text-xs font-semibold text-indigo-700">
                  Voice Interview
                </span>
                <h2 className="text-xl font-bold text-slate-900">
                  {isStartingInterview || sessionStatus === "preparing"
                    ? "Starting your interview..."
                    : currentQuestion || transcript.length > 0
                    ? "Resume your interview"
                    : "Ready to start your interview?"}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {isStartingInterview || sessionStatus === "preparing"
                    ? "Connecting microphone and preparing your opening question with AI. Please stay on this screen..."
                    : "Questions are spoken aloud, and your microphone opens automatically when each question finishes. You can review and edit your answer before submitting."}
                </p>
              </div>

              {/* Permission & Audio Support Banner */}
              {micPermission === "denied" && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <span className="text-base">&times;</span>
                    <span>Microphone Permission Required</span>
                  </div>
                  <p>{micErrorMessage || "Microphone access was blocked by your browser."}</p>
                  <p className="text-slate-600">
                    <strong>How to fix:</strong> Click the padlock or settings icon in your browser address bar, allow microphone access, and click Start Interview below to retry.
                  </p>
                </div>
              )}

              {micPermission === "unsupported" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                  <p className="font-bold">Browser Audio Capture Unsupported</p>
                  <p className="mt-1">{micErrorMessage}</p>
                </div>
              )}

              {errorNotice && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="font-bold">Could Not Start Interview Question</p>
                    <p className="mt-1">{errorNotice}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setErrorNotice("")}
                    className="text-rose-800 font-bold"
                    aria-label="Dismiss error"
                  >
                    &times;
                  </button>
                </div>
              )}

              {/* Concise Audio & Privacy Tips */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800">Before you begin:</p>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-600">
                  <li>Speak naturally in English, Hindi, or Marathi.</li>
                  <li>Review or edit your answer text before submitting each turn.</li>
                  <li>Audio and video stay in your browser and are never stored on a server.</li>
                </ul>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleStartInterviewFlow}
                  disabled={isStartingInterview || sessionStatus === "preparing"}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 transition disabled:opacity-75 disabled:cursor-not-allowed"
                >
                  {isStartingInterview || sessionStatus === "preparing" ? (
                    <>
                      <svg
                        className="h-5 w-5 animate-spin text-white"
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                        />
                      </svg>
                      <span>Starting interview...</span>
                    </>
                  ) : (
                    <>
                      <svg
                        className="h-5 w-5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" x2="12" y1="19" y2="22" />
                      </svg>
                      <span>
                        {micPermission === "granted"
                          ? currentQuestion || transcript.length > 0
                            ? "Resume Interview"
                            : "Start Interview"
                          : currentQuestion || transcript.length > 0
                          ? "Grant Microphone & Resume Interview"
                          : "Grant Microphone & Start Interview"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ACTIVE INTERVIEW SESSIONS (Speaking / Listening / Processing) */}
          {sessionStatus !== "ready" &&
            sessionStatus !== "completed" &&
            (Boolean(currentQuestion) || sessionStatus !== "preparing") && (
            <div className="space-y-4">
              {/* Question Card */}
              <div className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                      {isFollowUp
                        ? `Follow-up on Question ${currentQuestionNumber}`
                        : `Question ${currentQuestionNumber} of ~${totalTargetQuestions}`}
                    </span>
                    {focusArea && (
                      <span className="text-xs text-slate-500 font-medium">
                        &bull; {focusArea}
                      </span>
                    )}
                  </div>

                  {/* Replay audio button */}
                  <button
                    type="button"
                    onClick={handleReplayQuestion}
                    disabled={isAudioSpeaking}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 transition disabled:opacity-50"
                    title="Replay Question Audio"
                  >
                    <svg
                      className="h-3.5 w-3.5 text-indigo-600"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    </svg>
                    <span>Replay Audio</span>
                  </button>
                </div>

                {/* Spoken Question Text */}
                <div className="relative">
                  <p className="text-base font-semibold leading-relaxed text-slate-900 sm:text-lg">
                    {currentQuestion || "Preparing question..."}
                  </p>

                  {isAudioSpeaking && (
                    <div className="mt-4 flex items-center gap-1">
                      <span className="text-xs font-semibold text-indigo-600 mr-2">
                        Speaking:
                      </span>
                      <span className="h-4 w-1 animate-pulse rounded-full bg-indigo-600" />
                      <span className="h-6 w-1 animate-pulse rounded-full bg-indigo-600 animation-delay-150" />
                      <span className="h-3 w-1 animate-pulse rounded-full bg-indigo-600 animation-delay-300" />
                      <span className="h-5 w-1 animate-pulse rounded-full bg-indigo-600 animation-delay-75" />
                      <span className="h-2 w-1 animate-pulse rounded-full bg-indigo-600 animation-delay-200" />
                    </div>
                  )}
                </div>
              </div>

              {/* Candidate Spoken Answer Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Your Answer
                    </span>
                    {sessionStatus === "listening" && isRecordingAudio && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <span className="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-600" />
                        <span>
                          Listening (
                          {sttMode === "gemini"
                            ? `${Math.floor(recordingSeconds / 60)}:${String(
                                recordingSeconds % 60
                              ).padStart(2, "0")}`
                            : "Live"}
                          )
                        </span>
                      </span>
                    )}
                    {isTranscribingAudio && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                        <span>Transcribing...</span>
                      </span>
                    )}
                    {detectedSpeechLang && !isRecordingAudio && !isTranscribingAudio && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {detectedSpeechLang === "mr"
                          ? "Marathi"
                          : detectedSpeechLang === "hi"
                          ? "Hindi"
                          : detectedSpeechLang === "mr-en"
                          ? "Marathi-English"
                          : detectedSpeechLang === "hi-en"
                          ? "Hindi-English"
                          : detectedSpeechLang === "mixed"
                          ? "Mixed Language"
                          : "English"}
                      </span>
                    )}
                  </div>

                  {sttMode === "browser" && (
                    <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      Browser Speech Mode
                    </span>
                  )}
                </div>

                {/* Explicit Fallback Notice when Browser Speech API is selected */}
                {sttMode === "browser" && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      Using browser speech recognition. Switch back to AI transcription for better accuracy.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSwitchSttMode("gemini")}
                      className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                    >
                      Use AI Transcription
                    </button>
                  </div>
                )}

                {/* Main Answer Stage: Recording / Transcribing / Editable Transcript */}
                {isTranscribingAudio ? (
                  <div className="flex min-h-[110px] flex-col items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50/40 p-6 text-center space-y-2">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                    <p className="text-xs font-semibold text-indigo-950">
                      Transcribing your answer...
                    </p>
                  </div>
                ) : sessionStatus === "listening" &&
                  sttMode === "gemini" &&
                  isRecordingAudio ? (
                  <div className="space-y-3">
                    <div className="flex min-h-[100px] flex-col items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 text-center space-y-1.5">
                      <div className="flex items-center gap-2 text-emerald-800 font-semibold text-xs">
                        <span className="h-2.5 w-2.5 animate-ping rounded-full bg-emerald-600" />
                        <span>
                          Listening ({Math.floor(recordingSeconds / 60)}:
                          {String(recordingSeconds % 60).padStart(2, "0")})
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 max-w-md">
                        Speak your answer, then click{" "}
                        <strong>Stop &amp; Transcribe Answer</strong> when finished.
                      </p>
                    </div>
                    {liveTranscript && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                        <span className="font-semibold text-slate-500 block mb-1">
                          Current answer text:
                        </span>
                        <p>{liveTranscript}</p>
                      </div>
                    )}
                  </div>
                ) : sessionStatus === "speaking" ? (
                  <div className="min-h-[100px] rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-800 flex items-center">
                    <p className="italic text-slate-400">
                      Listen to the question above. Your microphone will start when the interviewer finishes.
                    </p>
                  </div>
                ) : sessionStatus === "processing" ? (
                  <div className="min-h-[100px] rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-800 space-y-2">
                    {liveTranscript ? (
                      <p className="font-normal text-slate-800">{liveTranscript}</p>
                    ) : null}
                    <p className="italic text-xs text-indigo-600">
                      Processing your answer...
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="candidate-transcript-editor"
                        className="text-xs font-medium text-slate-600"
                      >
                        Review or edit your answer before submitting:
                      </label>
                      {liveTranscript && (
                        <button
                          type="button"
                          onClick={() => {
                            setLiveTranscript("");
                            latestTranscriptRef.current = "";
                          }}
                          className="text-[11px] font-medium text-slate-500 hover:text-rose-600"
                        >
                          Clear text
                        </button>
                      )}
                    </div>
                    <textarea
                      id="candidate-transcript-editor"
                      rows={4}
                      value={liveTranscript}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setLiveTranscript(nextVal);
                        latestTranscriptRef.current = nextVal;
                        setHasUnclearSpeech(
                          /\[(?:\s*unclear[^\]]*|\?[^\]]+\?)\]/i.test(nextVal)
                        );
                      }}
                      placeholder="Your transcribed answer will appear here, or you can type and edit directly..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm leading-relaxed text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-200"
                    />
                    {hasUnclearSpeech && (
                      <div
                        role="status"
                        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                      >
                        Some unclear words were marked as{" "}
                        <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                          [unclear]
                        </code>
                        . Please review and edit them before submitting.
                      </div>
                    )}
                  </div>
                )}

                {/* STT Error Banner with Retry & Browser Fallback Option */}
                {sttError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{sttError}</p>
                      <button
                        type="button"
                        onClick={() => setSttError("")}
                        className="text-rose-800 font-bold"
                        aria-label="Dismiss transcription error"
                      >
                        &times;
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {hasRetryableAudio && (
                        <button
                          type="button"
                          disabled={isTranscribingAudio}
                          onClick={handleRetryGeminiTranscription}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Retry Transcription
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isTranscribingAudio}
                        onClick={() =>
                          startListeningForAnswer({
                            preserveExistingText: Boolean(
                              latestTranscriptRef.current.trim()
                            ),
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Record Again
                      </button>
                      {sttMode === "gemini" && (
                        <button
                          type="button"
                          onClick={() => handleSwitchSttMode("browser")}
                          className="rounded-lg border border-amber-300 bg-amber-100/80 px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-200/70"
                        >
                          Use Browser Speech
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Error Notice if any */}
                {errorNotice && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex flex-wrap items-center justify-between gap-2">
                    <span>{errorNotice}</span>
                    <div className="flex items-center gap-2">
                      {sttMode === "gemini" && (
                        <button
                          type="button"
                          onClick={() => handleSwitchSttMode("browser")}
                          className="rounded-md bg-amber-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-900"
                        >
                          Use Browser Speech
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setErrorNotice("")}
                        className="text-amber-900 font-bold ml-1"
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                )}

                {/* Candidate Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="text-xs text-slate-500">
                    {isTranscribingAudio
                      ? "Transcribing your answer..."
                      : sessionStatus === "listening" &&
                        sttMode === "gemini" &&
                        isRecordingAudio
                      ? "Click 'Stop & Transcribe Answer' when you finish speaking."
                      : sessionStatus === "listening"
                      ? "Review your answer above, then click 'Submit Answer'."
                      : sessionStatus === "speaking"
                      ? "Listening starts after the question finishes."
                      : statusMessage}
                  </div>

                  {sessionStatus === "listening" && (
                    <div className="flex flex-wrap items-center gap-2">
                      {sttMode === "gemini" && isRecordingAudio ? (
                        <button
                          type="button"
                          disabled={isTranscribingAudio}
                          onClick={handleStopAndTranscribe}
                          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 transition"
                        >
                          <span className="h-2.5 w-2.5 rounded-xs bg-white" />
                          <span>Stop &amp; Transcribe Answer</span>
                        </button>
                      ) : (
                        <>
                          {sttMode === "gemini" && !isRecordingAudio && (
                            <>
                              <button
                                type="button"
                                disabled={isTranscribingAudio}
                                onClick={() =>
                                  startListeningForAnswer({
                                    preserveExistingText: true,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
                              >
                                + Record More
                              </button>
                              <button
                                type="button"
                                disabled={isTranscribingAudio}
                                onClick={() =>
                                  startListeningForAnswer({
                                    preserveExistingText: false,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition"
                              >
                                Re-record
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={isTranscribingAudio}
                            onClick={handleSubmitAnswer}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 transition"
                          >
                            <svg
                              className="h-4 w-4"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                            <span>
                              {sttMode === "browser"
                                ? "Done Speaking • Submit Answer"
                                : "Submit Answer"}
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* COMPLETED / EVALUATING STATE */}
          {sessionStatus === "completed" && (
            <div className="rounded-2xl border border-indigo-100 bg-white p-8 text-center shadow-xs space-y-4">
              {isEvaluating || isEndingInterview ? (
                <>
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {isTranscribingAudio
                      ? "Transcribing your answer..."
                      : "Preparing your evaluation..."}
                  </h2>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    {statusMessage || "Analyzing your interview responses..."}
                  </p>
                </>
              ) : null}

              {!isEvaluating && !isEndingInterview && emptyTranscriptNotice && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-900 space-y-3 max-w-lg mx-auto"
                >
                  <p className="font-bold text-sm text-amber-950">
                    Interview Ended Without Recorded Answers
                  </p>
                  <p>{emptyTranscriptNotice}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <Link
                      href="/interview-practice"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Back to Setup
                    </Link>
                    {currentQuestion && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmptyTranscriptNotice("");
                          startListeningForAnswer();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        Resume Interview
                      </button>
                    )}
                  </div>
                </div>
              )}

              {evalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800 space-y-3 max-w-lg mx-auto"
                >
                  <p className="font-bold text-sm text-rose-900">
                    Evaluation Could Not Be Completed
                  </p>
                  <p>{evalError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isEvaluating || isEndingInterview}
                      onClick={() => handleCompleteInterview(transcript)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      Retry Evaluation
                    </button>
                    <Link
                      href="/interview-practice"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Back to Setup
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Auxiliary Panels (Camera & Live Turn Feed) */}
        <div className="space-y-6">
          <CameraPreview
            isEnabled={cameraEnabled}
            onToggle={() => setCameraEnabled((prev) => !prev)}
          />

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Session Q&A Turns ({transcript.length})
              </h3>
              <span className="text-[10px] text-slate-400">
                {mainQuestionsCompletedSoFar}/{totalTargetQuestions} Main Qs
              </span>
            </div>

            {transcript.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">
                Your answered questions will appear here.
              </p>
            ) : (
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                {transcript.map((t, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-[11px] space-y-1"
                  >
                    <p className="font-semibold text-indigo-900">
                      {t.isFollowUp
                        ? `Follow-up (Q${t.questionNumber || 1}): `
                        : `Q${t.questionNumber || idx + 1}: `}
                      {t.question}
                    </p>
                    <p className="text-slate-600 line-clamp-2">
                      &ldquo;{t.answer}&rdquo;
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
