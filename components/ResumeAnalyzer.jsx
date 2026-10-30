"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  getFileExtension,
  getFileTypeLabel,
  validateResumeFile,
} from "@/lib/resumeValidation";
import { extractResumeText } from "@/lib/resumeExtraction";
import {
  clearCachedResumeAnalysis,
  createResumeAnalysisFingerprint,
  createResumeId,
  findMatchingResumeAnalysisInHistory,
  getActiveResumeRef,
  getCachedResumeAnalysis,
  getExtractedResumeText,
  getResumeAnalysisById,
  getResumeFile,
  getSharedJobContext,
  saveResumeAnalysisToHistory,
  setActiveResumeRef,
  setCachedResumeAnalysis,
  setExtractedResumeText,
  setResumeFile,
  setSharedJobContext,
} from "@/lib/resumeSession";
import { extractSkills } from "@/lib/resumeSkills";
import ResumeFeedbackView from "@/components/ResumeFeedbackView";
import ResumeAnalysisLoading from "@/components/ResumeAnalysisLoading";

function formatFileSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ResumeAnalyzer() {
  const router = useRouter();
  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const analysisRequestIdRef = useRef(0);
  const isIntentionalResetRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const searchParams = useSearchParams();
  const requestedResumeId = searchParams.get("resumeId");
  const requestedFileName = searchParams.get("fileName");
  const requestedAnalysisId = searchParams.get("analysisId");
  const urlJobTitle = searchParams.get("jobTitle") || "";
  const urlCompanyName = searchParams.get("companyName") || "";

  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedText, setSelectedText] = useState("");
  const [skills, setSkills] = useState([]);
  const [selectedName, setSelectedName] = useState(requestedFileName ?? "");
  const [selectedType, setSelectedType] = useState(() =>
    requestedFileName
      ? getFileTypeLabel(getFileExtension(requestedFileName))
      : "",
  );
  const [jobTitle, setJobTitle] = useState(urlJobTitle);
  const [companyName, setCompanyName] = useState(urlCompanyName);
  const [jobDescription, setJobDescription] = useState("");
  const [error, setError] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isResolvingSavedResume, setIsResolvingSavedResume] = useState(
    Boolean(requestedResumeId),
  );
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [isMockFeedback, setIsMockFeedback] = useState(false);
  const analyzedResumeIdRef = useRef(null);

  // Clean up any in-flight request when navigating away or unmounting
  useEffect(() => {
    return () => {
      analysisRequestIdRef.current += 1;
      isIntentionalResetRef.current = true;
      if (abortControllerRef.current) {
        try {
          abortControllerRef.current.abort("unmount");
        } catch {
          // ignore
        }
      }
    };
  }, []);

  useEffect(() => {
    let isCurrentSelection = true;

    async function loadSelectedResume() {
      // Hydrate saved analysis feedback if loaded with an analysisId parameter
      if (requestedAnalysisId) {
        const saved = getResumeAnalysisById(requestedAnalysisId);
        if (saved?.feedback && isCurrentSelection) {
          setFeedback(saved.feedback);
          setIsMockFeedback(Boolean(saved.isMock));
          if (saved.fileName) setSelectedName(saved.fileName);
          if (saved.jobTitle) setJobTitle(saved.jobTitle);
          if (saved.companyName) setCompanyName(saved.companyName);
          if (saved.jobDescription) setJobDescription(saved.jobDescription);
          setHasSubmitted(true);
          analyzedResumeIdRef.current = saved.resumeId || requestedAnalysisId;
        }
        return;
      }

      let resumeId = requestedResumeId;
      let fileName = requestedFileName;

      if (!resumeId) {
        const activeRef = getActiveResumeRef();
        if (activeRef?.resumeId) {
          resumeId = activeRef.resumeId;
          fileName = activeRef.fileName;
        }
      }

      // If a different resume is selected than the one previously analyzed, clear previous results
      if (
        analyzedResumeIdRef.current &&
        resumeId &&
        analyzedResumeIdRef.current !== resumeId
      ) {
        if (isCurrentSelection) {
          setFeedback(null);
          setHasSubmitted(false);
          setError("");
          setIsAnalyzing(false);
          analyzedResumeIdRef.current = null;
        }
      } else if (!resumeId && analyzedResumeIdRef.current) {
        if (isCurrentSelection) {
          setFeedback(null);
          setHasSubmitted(false);
          setError("");
          setIsAnalyzing(false);
          analyzedResumeIdRef.current = null;
        }
      }

      // Hydrate job details from shared session if not entered yet
      const sharedContext = getSharedJobContext(resumeId);
      if (sharedContext) {
        if (urlJobTitle || sharedContext.jobTitle) {
          setJobTitle((prev) => prev || urlJobTitle || sharedContext.jobTitle);
        }
        if (urlCompanyName || sharedContext.companyName) {
          setCompanyName((prev) => prev || urlCompanyName || sharedContext.companyName);
        }
        if (sharedContext.jobDescription) {
          setJobDescription((prev) => prev || sharedContext.jobDescription);
        }
      }

      if (!resumeId) {
        setIsResolvingSavedResume(false);
        return;
      }

      setIsResolvingSavedResume(true);
      const file = getResumeFile(resumeId);
      const cachedText = getExtractedResumeText(resumeId);

      if (file) {
        if (!isCurrentSelection) return;
        setSelectedFile(file);
        setSelectedName(file.name);
        setSelectedType(getFileTypeLabel(getFileExtension(file.name)));

        if (cachedText) {
          setSelectedText(cachedText);
          setSkills(extractSkills(cachedText));
          setIsResolvingSavedResume(false);
        } else {
          setIsExtracting(true);
          try {
            const text = await extractResumeText(file);
            if (isCurrentSelection) {
              setSelectedText(text);
              setSkills(extractSkills(text));
              setExtractedResumeText(resumeId, text);
            }
          } catch (extractionError) {
            if (isCurrentSelection) {
              setError(
                extractionError instanceof Error
                  ? extractionError.message
                  : "The document could not be read.",
              );
            }
          } finally {
            if (isCurrentSelection) {
              setIsExtracting(false);
              setIsResolvingSavedResume(false);
            }
          }
        }
      } else if (cachedText) {
        if (!isCurrentSelection) return;
        setSelectedName(fileName || "Selected Resume");
        setSelectedType(
          fileName ? getFileTypeLabel(getFileExtension(fileName)) : "PDF/DOCX",
        );
        setSelectedText(cachedText);
        setSkills(extractSkills(cachedText));
        setIsResolvingSavedResume(false);
      } else {
        if (!isCurrentSelection) return;
        setIsResolvingSavedResume(false);
      }
    }

    loadSelectedResume();

    return () => {
      isCurrentSelection = false;
    };
  }, [
    requestedResumeId,
    requestedFileName,
    requestedAnalysisId,
    urlJobTitle,
    urlCompanyName,
  ]);

  const activeFeedback = hasSubmitted && feedback ? feedback : null;
  const activeIsMock = Boolean(hasSubmitted && feedback && isMockFeedback);

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    setError("");
    setHasSubmitted(false);
    setFeedback(null);
    analyzedResumeIdRef.current = null;

    if (!file) {
      return;
    }

    const validationError = validateResumeFile(file);

    if (validationError) {
      setSelectedFile(null);
      setSelectedText("");
      setSkills([]);
      setSelectedName("");
      setSelectedType("");
      setError(validationError);
    } else {
      setIsExtracting(true);
      try {
        const extractedText = await extractResumeText(file);
        const resumeId = createResumeId(file);

        setSelectedFile(file);
        setSelectedText(extractedText);
        setSkills(extractSkills(extractedText));
        setSelectedName(file.name);
        setSelectedType(getFileTypeLabel(getFileExtension(file.name)));

        setResumeFile(resumeId, file);
        setExtractedResumeText(resumeId, extractedText);
        setActiveResumeRef({ resumeId, fileName: file.name });
        setSharedJobContext({
          resumeId,
          jobTitle,
          companyName,
          jobDescription,
        });
      } catch (extractionError) {
        setSelectedFile(null);
        setSelectedText("");
        setSkills([]);
        setSelectedName("");
        setSelectedType("");
        setError(
          extractionError instanceof Error
            ? extractionError.message
            : "The document could not be read.",
        );
      } finally {
        setIsExtracting(false);
      }
    }

    event.target.value = "";
  }

  function resetAnalyzer() {
    analysisRequestIdRef.current += 1;
    isIntentionalResetRef.current = true;
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort("user_reset");
      } catch {
        // ignore
      }
      abortControllerRef.current = null;
    }
    isSubmittingRef.current = false;
    clearCachedResumeAnalysis();
    setSelectedFile(null);
    setSelectedText("");
    setSkills([]);
    setSelectedName("");
    setSelectedType("");
    setJobTitle("");
    setCompanyName("");
    setJobDescription("");
    setError("");
    setIsAnalyzing(false);
    setHasSubmitted(false);
    setFeedback(null);
    setIsMockFeedback(false);
    analyzedResumeIdRef.current = null;
  }

  function handleTakeInterview() {
    let resumeId = requestedResumeId;
    let fileName = selectedName || requestedFileName || "";

    if (selectedFile) {
      if (!resumeId) {
        resumeId = createResumeId(selectedFile);
      }
      fileName = selectedFile.name;
      setResumeFile(resumeId, selectedFile);
    }

    if (resumeId && selectedText) {
      setExtractedResumeText(resumeId, selectedText);
    }

    setSharedJobContext({
      resumeId,
      jobTitle,
      companyName,
      jobDescription,
    });

    if (resumeId) {
      setActiveResumeRef({ resumeId, fileName });
    }

    const params = new URLSearchParams();
    if (resumeId) params.set("resumeId", resumeId);
    if (fileName) params.set("fileName", fileName);
    if (jobTitle) params.set("jobTitle", jobTitle);
    if (companyName) params.set("companyName", companyName);

    const queryStr = params.toString() ? `?${params.toString()}` : "";
    router.push(`/interview-practice${queryStr}`);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (
      isSubmittingRef.current ||
      isAnalyzing ||
      isExtracting ||
      isResolvingSavedResume
    ) {
      return;
    }

    if (!selectedFile && !selectedText) {
      setError("Choose a PDF or DOCX resume before analyzing.");
      fileInputRef.current?.focus();
      return;
    }

    const currentRequestId = ++analysisRequestIdRef.current;
    isIntentionalResetRef.current = false;
    isSubmittingRef.current = true;
    setHasSubmitted(false);
    setFeedback(null);
    setError("");
    setIsAnalyzing(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => {
      try {
        controller.abort(new Error("Request timed out"));
      } catch {
        // ignore
      }
    }, 75000);

    try {
      let extractedText = selectedText;
      let resumeId = requestedResumeId;

      if (!extractedText && selectedFile) {
        extractedText = await extractResumeText(selectedFile);
        resumeId = resumeId || createResumeId(selectedFile);
        setSelectedText(extractedText);
        setSkills(extractSkills(extractedText));
        setResumeFile(resumeId, selectedFile);
        setExtractedResumeText(resumeId, extractedText);
      }

      if (
        analysisRequestIdRef.current !== currentRequestId ||
        isIntentionalResetRef.current
      ) {
        clearTimeout(timeoutId);
        return;
      }

      if (resumeId) {
        setActiveResumeRef({
          resumeId,
          fileName: selectedName || selectedFile?.name || requestedFileName || "",
        });
      }

      setSharedJobContext({
        resumeId,
        jobTitle,
        companyName,
        jobDescription,
      });

      if (!extractedText || extractedText.trim().length < 50) {
        throw new Error(
          "Not enough resume text to analyze. Scanned or image-only PDFs are not supported.",
        );
      }

      const cacheInputs = {
        resumeText: extractedText,
        jobTitle,
        companyName,
        jobDescription,
      };

      // 1. Check if an identical analysis already exists in History
      const existingHistoryItem = findMatchingResumeAnalysisInHistory(cacheInputs);
      if (existingHistoryItem?.feedback) {
        clearTimeout(timeoutId);
        saveResumeAnalysisToHistory({
          id: existingHistoryItem.id,
          fileName:
            selectedName ||
            selectedFile?.name ||
            requestedFileName ||
            existingHistoryItem.fileName ||
            "Resume.pdf",
          resumeId,
          jobTitle: jobTitle.trim(),
          companyName: companyName.trim(),
          jobDescription: jobDescription.trim(),
          feedback: existingHistoryItem.feedback,
          isMock: Boolean(existingHistoryItem.isMock),
          model: existingHistoryItem.model || "",
          analyzedAt: existingHistoryItem.analyzedAt, // PRESERVES original analyzedAt
          lastUsedAt: new Date().toISOString(), // UPDATES lastUsedAt
          fingerprint: existingHistoryItem.fingerprint,
          resumeText: extractedText,
        });

        if (
          analysisRequestIdRef.current !== currentRequestId ||
          isIntentionalResetRef.current
        ) {
          return;
        }

        setFeedback(existingHistoryItem.feedback);
        setIsMockFeedback(Boolean(existingHistoryItem.isMock));
        setHasSubmitted(true);
        analyzedResumeIdRef.current = resumeId;
        return;
      }

      // 2. Check in-memory cache
      const cachedResult = getCachedResumeAnalysis(cacheInputs);
      if (cachedResult?.feedback) {
        clearTimeout(timeoutId);
        saveResumeAnalysisToHistory({
          fileName:
            selectedName || selectedFile?.name || requestedFileName || "Resume.pdf",
          resumeId,
          jobTitle: jobTitle.trim(),
          companyName: companyName.trim(),
          jobDescription: jobDescription.trim(),
          feedback: cachedResult.feedback,
          isMock: Boolean(cachedResult.mock),
          model: cachedResult.model || "",
          resumeText: extractedText,
        });

        if (
          analysisRequestIdRef.current !== currentRequestId ||
          isIntentionalResetRef.current
        ) {
          return;
        }

        setFeedback(cachedResult.feedback);
        setIsMockFeedback(Boolean(cachedResult.mock));
        setHasSubmitted(true);
        analyzedResumeIdRef.current = resumeId;
        return;
      }

      const response = await fetch("/api/resume-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeText: extractedText,
          jobTitle,
          companyName,
          jobDescription,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (
        analysisRequestIdRef.current !== currentRequestId ||
        isIntentionalResetRef.current
      ) {
        return;
      }

      const result = await response.json().catch(() => null);

      if (
        analysisRequestIdRef.current !== currentRequestId ||
        isIntentionalResetRef.current
      ) {
        return;
      }

      if (!response.ok || !result?.feedback) {
        throw new Error(
          result?.error ?? "Resume analysis failed. Please try again.",
        );
      }

      setCachedResumeAnalysis(cacheInputs, {
        feedback: result.feedback,
        mock: Boolean(result.mock),
        model: result.model || "",
      });
      saveResumeAnalysisToHistory({
        fileName:
          selectedName || selectedFile?.name || requestedFileName || "Resume.pdf",
        resumeId,
        jobTitle: jobTitle.trim(),
        companyName: companyName.trim(),
        jobDescription: jobDescription.trim(),
        feedback: result.feedback,
        isMock: Boolean(result.mock),
        model: result.model || "",
        resumeText: extractedText,
      });
      setFeedback(result.feedback);
      setIsMockFeedback(Boolean(result.mock));
      setHasSubmitted(true);
      analyzedResumeIdRef.current = resumeId;
    } catch (analysisError) {
      clearTimeout(timeoutId);

      if (
        analysisRequestIdRef.current !== currentRequestId ||
        isIntentionalResetRef.current
      ) {
        return;
      }

      const isTimeout =
        controller.signal.reason?.message === "Request timed out" ||
        analysisError?.message === "Request timed out";

      if (isTimeout) {
        setError(
          "Resume analysis request timed out. Please check your network connection and try again.",
        );
      } else if (analysisError?.name === "AbortError") {
        // Non-timeout cancellation (e.g. user reset or navigation) — do not show error
        return;
      } else {
        setError(
          analysisError instanceof Error
            ? analysisError.message
            : "Resume analysis failed. Please try again.",
        );
      }
    } finally {
      if (analysisRequestIdRef.current === currentRequestId) {
        abortControllerRef.current = null;
        isSubmittingRef.current = false;
        setIsAnalyzing(false);
      }
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Choose a resume
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Files stay in this page&apos;s memory. Nothing is uploaded or
              permanently saved.
            </p>
          </div>
        </div>

        {requestedFileName &&
        !selectedFile &&
        !selectedText &&
        !isResolvingSavedResume &&
        !isExtracting ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
            <span className="font-semibold">{requestedFileName}</span> was
            selected from My Resumes, but the local file is no longer available
            after navigation. Please choose it again below.
          </div>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleFileChange}
          className="sr-only"
          aria-label="Choose a PDF or DOCX resume"
        />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={isExtracting || isResolvingSavedResume}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            {isExtracting || isResolvingSavedResume
              ? "Extracting text..."
              : selectedFile || selectedText
                ? "Change resume"
                : "Choose resume"}
          </button>
          <Link
            href="/resumes"
            className="inline-flex rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            Choose Another Resume from My Resumes
          </Link>
        </div>

        {selectedName ? (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
            <p className="font-semibold wrap-break-word">{selectedName}</p>
            <p className="text-xs text-emerald-700">
              {selectedType}
              {selectedFile ? ` · ${formatFileSize(selectedFile.size)}` : ""}
              {selectedText
                ? " · Text extracted and ready"
                : ""}
            </p>
          </div>
        ) : null}

        <p className="mt-3 text-xs leading-5 text-slate-500">
          Accepted formats: PDF and DOCX. Maximum file size: 10 MB.
        </p>
        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800"
          >
            {error}
          </p>
        ) : null}
      </section>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Optional job details
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          Add a target role or job description to tailor the analysis to a specific position.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Job title
            <input
              type="text"
              value={jobTitle}
              onChange={(event) => {
                setJobTitle(event.target.value);
                setHasSubmitted(false);
                setFeedback(null);
              }}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              placeholder="e.g. Software Engineer"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Company name
            <input
              type="text"
              value={companyName}
              onChange={(event) => {
                setCompanyName(event.target.value);
                setHasSubmitted(false);
                setFeedback(null);
              }}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              placeholder="e.g. Example Technologies"
            />
          </label>
        </div>

        <label className="mt-4 block text-sm font-medium text-slate-700">
          Job description
          <textarea
            value={jobDescription}
            onChange={(event) => {
              setJobDescription(event.target.value);
              setHasSubmitted(false);
              setFeedback(null);
            }}
            rows={7}
            className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal leading-6 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
            placeholder="Paste a job posting here (optional)"
          />
        </label>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800 flex items-start justify-between gap-3"
          >
            <div>
              <p className="font-semibold">Analysis Notice</p>
              <p className="mt-0.5 text-xs text-red-700">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setError("")}
              className="text-red-700 font-bold hover:text-red-900"
              aria-label="Dismiss error"
            >
              &times;
            </button>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={isAnalyzing || isExtracting || isResolvingSavedResume}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            {isAnalyzing ? (
              <>
                <svg
                  className="h-4 w-4 animate-spin motion-reduce:animate-none text-white"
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
                    d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                  />
                </svg>
                <span>Analyzing...</span>
              </>
            ) : isExtracting || isResolvingSavedResume ? (
              "Extracting text..."
            ) : (
              "Analyze Resume"
            )}
          </button>
          <button
            type="button"
            onClick={handleTakeInterview}
            disabled={isExtracting || isResolvingSavedResume}
            className="rounded-lg border border-indigo-600 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            Take Interview
          </button>
          {selectedText || selectedFile || feedback || isAnalyzing ? (
            <button
              type="button"
              onClick={resetAnalyzer}
              className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Reset
            </button>
          ) : null}
        </div>
      </form>

      {isAnalyzing ? (
        <ResumeAnalysisLoading
          hasJobContext={Boolean(
            jobTitle?.trim() || jobDescription?.trim() || companyName?.trim(),
          )}
          jobTitle={jobTitle?.trim()}
        />
      ) : activeFeedback ? (
        <div className="space-y-4">
          {requestedAnalysisId ? (
            <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 text-xs">
              <span className="font-medium text-indigo-900">
                Viewing saved analysis for <strong>{selectedName || "Resume"}</strong>
              </span>
              <Link
                href="/resume-analyzer/history"
                className="font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
              >
                &larr; Back to Analysis History
              </Link>
            </div>
          ) : null}
          <ResumeFeedbackView feedback={activeFeedback} isMock={activeIsMock} />
        </div>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">Analysis results</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Choose a resume and select Analyze Resume to see your feedback.
          </p>
        </section>
      )}
    </div>
  );
}
