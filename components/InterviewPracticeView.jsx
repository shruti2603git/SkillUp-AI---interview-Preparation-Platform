"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import {
  getFileExtension,
  getFileTypeLabel,
  validateResumeFile,
} from "@/lib/resumeValidation";
import { extractResumeText } from "@/lib/resumeExtraction";
import {
  createResumeId,
  getActiveResumeRef,
  getExtractedResumeText,
  getInterviewSetupConfig,
  getResumeFile,
  getSharedJobContext,
  setActiveResumeRef,
  setExtractedResumeText,
  setInterviewSetupConfig,
  setResumeFile,
  setSharedJobContext,
} from "@/lib/resumeSession";
import {
  clearActiveInterviewSessionPointer,
  createInterviewSessionId,
  createProbableQuestionsId,
  getInterviewHistory,
  getProbableQuestionsById,
  getSavedInterviews,
  getSavedQuestionLists,
  isSavedInterview,
  isSavedQuestionList,
  saveInterviewSession,
  saveProbableQuestionsToHistory,
} from "@/lib/interviewSession";
import { extractSkills } from "@/lib/resumeSkills";

function formatFileSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(dateInput) {
  if (!dateInput) return "";
  try {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(d);
  } catch {
    return "";
  }
}

const INTERVIEW_TYPES = [
  {
    id: "Technical",
    title: "Technical",
    description: "Programming, technical concepts, and role-specific skills.",
  },
  {
    id: "HR / Behavioral",
    title: "HR / Behavioral",
    description: "Teamwork, communication, strengths, and workplace situations.",
  },
  {
    id: "Project-based",
    title: "Project-based",
    description: "Projects, technical decisions, challenges, and contributions.",
  },
  {
    id: "Mixed interview",
    title: "Mixed interview",
    description: "A combination of technical, HR, and project-based questions.",
  },
];

const EXPERIENCE_LEVELS = [
  {
    id: "Fresher / Entry Level",
    title: "Fresher / Entry Level",
    subtitle: "0–1 yrs",
  },
  {
    id: "Intermediate",
    title: "Intermediate",
    subtitle: "1–4 yrs",
  },
  {
    id: "Experienced",
    title: "Experienced",
    subtitle: "4+ yrs",
  },
];

const DIFFICULTY_LEVELS = [
  { id: "Easy", title: "Easy" },
  { id: "Medium", title: "Medium" },
  { id: "Hard", title: "Hard" },
];

const VALID_QUESTION_COUNTS = [5, 10, 15];

const QUESTION_COUNTS = [
  { count: 5, label: "5 Questions", hint: "~15 min" },
  { count: 10, label: "10 Questions", hint: "~30 min" },
  { count: 15, label: "15 Questions", hint: "~45 min" },
];

function normalizeQuestionCount(value) {
  const num = Number(value);
  return VALID_QUESTION_COUNTS.includes(num) ? num : 5;
}

export default function InterviewPracticeView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fileInputRef = useRef(null);

  const requestedResumeId = searchParams.get("resumeId");
  const requestedFileName = searchParams.get("fileName");
  const urlJobTitle = searchParams.get("jobTitle") || "";
  const urlCompanyName = searchParams.get("companyName") || "";
  const requestedView = searchParams.get("view");

  // Active view is strictly derived from URL query parameter (?view=history).
  // Navigating to /interview-practice (e.g., via "Configure New Interview") always opens "setup",
  // even when Next.js cacheComponents preserves the mounted client component instance.
  const activeView = requestedView === "history" ? "history" : "setup";

  // 1. Resume state
  const [selectedResumeId, setSelectedResumeId] = useState(requestedResumeId ?? "");
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedText, setSelectedText] = useState("");
  const [skills, setSkills] = useState([]);
  const [selectedName, setSelectedName] = useState(requestedFileName ?? "");
  const [selectedType, setSelectedType] = useState(() =>
    requestedFileName ? getFileTypeLabel(getFileExtension(requestedFileName)) : ""
  );

  // 2. Job context state (initialized deterministically for SSR; hydrated from sessionStorage in useEffect)
  const [jobTitle, setJobTitle] = useState(urlJobTitle);
  const [companyName, setCompanyName] = useState(urlCompanyName);
  const [jobDescription, setJobDescription] = useState("");

  // 3. Interview configuration state (initialized deterministically for SSR; hydrated in useEffect)
  const [interviewType, setInterviewType] = useState("Mixed interview");
  const [experienceLevel, setExperienceLevel] = useState("Fresher / Entry Level");
  const [difficulty, setDifficulty] = useState("Medium");
  const [questionCount, setQuestionCount] = useState(5);
  const [historyItems, setHistoryItems] = useState([]);

  // 4. UI status, error & 20 Probable Questions state
  const [error, setError] = useState("");
  const [roleError, setRoleError] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [isResolvingSavedResume, setIsResolvingSavedResume] = useState(
    Boolean(requestedResumeId)
  );
  const [isGeneratingProbable, setIsGeneratingProbable] = useState(false);
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [probableQuestionsError, setProbableQuestionsError] = useState("");
  const [activeProbableEntry, setActiveProbableEntry] = useState(null);
  const [expandedTranscriptId, setExpandedTranscriptId] = useState(null);
  const isStartingRef = useRef(false);
  const isGeneratingProbableRef = useRef(false);

  // Partition history items into two mutually exclusive sets:
  // 1. Saved mock interviews
  // 2. Saved 20 probable questions lists
  const savedInterviews = historyItems.filter(isSavedInterview);
  const savedQuestionLists = historyItems.filter(isSavedQuestionList);

  // Ensure interview starting loading state is always reset when setup view is active / revisited
  useEffect(() => {
    isStartingRef.current = false;

    async function resetStartingState() {
      setIsStartingSession(false);
      isStartingRef.current = false;
    }
    resetStartingState();

    function handleWindowActive() {
      setIsStartingSession(false);
      isStartingRef.current = false;
    }

    window.addEventListener("pageshow", handleWindowActive);
    window.addEventListener("focus", handleWindowActive);
    window.addEventListener("popstate", handleWindowActive);

    return () => {
      window.removeEventListener("pageshow", handleWindowActive);
      window.removeEventListener("focus", handleWindowActive);
      window.removeEventListener("popstate", handleWindowActive);
      isStartingRef.current = false;
    };
  }, []);

  // Load resume and hydrate job context on mount or param change
  useEffect(() => {
    let isCurrent = true;

    async function loadContext() {
      // 1. Resolve resume reference
      let resumeId = requestedResumeId;
      let fileName = requestedFileName;

      if (!resumeId) {
        const activeRef = getActiveResumeRef();
        if (activeRef?.resumeId) {
          resumeId = activeRef.resumeId;
          fileName = activeRef.fileName;
        }
      }

      if (resumeId && isCurrent) {
        setSelectedResumeId(resumeId);
      }

      // 2. Hydrate job details if not already typed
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

      // 3. Hydrate saved configuration and interview history if available
      const savedConfig = getInterviewSetupConfig();
      if (savedConfig) {
        if (savedConfig.experienceLevel) setExperienceLevel(savedConfig.experienceLevel);
        if (savedConfig.difficulty) setDifficulty(savedConfig.difficulty);
        if (savedConfig.questionCount) {
          setQuestionCount(normalizeQuestionCount(savedConfig.questionCount));
        }
        if (savedConfig.interviewType) setInterviewType(savedConfig.interviewType);
      }

      if (isCurrent) {
        setHistoryItems(getInterviewHistory());
      }

      if (!resumeId) {
        setIsResolvingSavedResume(false);
        return;
      }

      setIsResolvingSavedResume(true);
      const file = getResumeFile(resumeId);
      const cachedText = getExtractedResumeText(resumeId);

      if (file) {
        if (!isCurrent) return;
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
            if (isCurrent) {
              setSelectedText(text);
              setSkills(extractSkills(text));
              setExtractedResumeText(resumeId, text);
            }
          } catch (extractionErr) {
            if (isCurrent) {
              setError(
                extractionErr instanceof Error
                  ? extractionErr.message
                  : "The document could not be read."
              );
            }
          } finally {
            if (isCurrent) {
              setIsExtracting(false);
              setIsResolvingSavedResume(false);
            }
          }
        }
      } else if (cachedText) {
        if (!isCurrent) return;
        setSelectedName(fileName || "Selected Resume");
        setSelectedType(
          fileName ? getFileTypeLabel(getFileExtension(fileName)) : "PDF/DOCX"
        );
        setSelectedText(cachedText);
        setSkills(extractSkills(cachedText));
        setIsResolvingSavedResume(false);
      } else {
        if (!isCurrent) return;
        setIsResolvingSavedResume(false);
      }
    }

    loadContext();

    return () => {
      isCurrent = false;
    };
  }, [requestedResumeId, requestedFileName, urlJobTitle, urlCompanyName, requestedView]);

  function handleSwitchView(targetView) {
    setIsStartingSession(false);
    isStartingRef.current = false;
    setActiveProbableEntry(null);
    setExpandedTranscriptId(null);
    setProbableQuestionsError("");
    const params = new URLSearchParams(searchParams.toString());
    if (targetView === "history") {
      params.set("view", "history");
      setHistoryItems(getInterviewHistory());
    } else {
      params.delete("view");
      clearActiveInterviewSessionPointer();
    }
    const queryStr = params.toString() ? `?${params.toString()}` : "";
    router.push(`/interview-practice${queryStr}`);
  }

  function handleOpenSavedProbableQuestions(entryOrId) {
    const entry =
      typeof entryOrId === "string"
        ? getProbableQuestionsById(entryOrId)
        : entryOrId;
    if (!entry || !Array.isArray(entry.questions) || entry.questions.length === 0) {
      return;
    }
    setProbableQuestionsError("");
    setActiveProbableEntry(entry);
  }

  async function handleGenerateProbableQuestions() {
    if (
      isGeneratingProbableRef.current ||
      isGeneratingProbable ||
      isExtracting ||
      isResolvingSavedResume
    ) {
      return;
    }

    if (!jobTitle.trim()) {
      setRoleError("Please enter your target job role to continue.");
      const inputEl = document.getElementById("target-job-role");
      if (inputEl) inputEl.focus();
      return;
    }

    isGeneratingProbableRef.current = true;
    setIsGeneratingProbable(true);
    setRoleError("");
    setProbableQuestionsError("");

    let resumeId =
      requestedResumeId || selectedResumeId || getActiveResumeRef()?.resumeId || "";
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

    if (resumeId) {
      setActiveResumeRef({ resumeId, fileName });
    }

    const cleanJobTitle = jobTitle.trim();
    const cleanCompanyName = companyName.trim();
    const cleanJobDescription = jobDescription.trim();

    setSharedJobContext({
      resumeId,
      jobTitle: cleanJobTitle,
      companyName: cleanCompanyName,
      jobDescription: cleanJobDescription,
    });

    const resolvedResumeText =
      selectedText || (resumeId ? getExtractedResumeText(resumeId) : "");
    const hasResume = Boolean(selectedFile || resolvedResumeText || fileName);
    const hasJobDescription = Boolean(cleanJobDescription);

    let contextSource = "General questions for target role";
    if (hasResume && hasJobDescription) {
      contextSource = "Resume & Job Description";
    } else if (hasResume) {
      contextSource = "Resume & Target Role";
    } else if (hasJobDescription) {
      contextSource = "Job Description & Target Role";
    }

    try {
      const res = await fetch("/api/interview/probable-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobTitle: cleanJobTitle,
          companyName: cleanCompanyName,
          jobDescription: cleanJobDescription,
          resumeText: resolvedResumeText || "",
          experienceLevel,
          difficulty,
          interviewType,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (
        !res.ok ||
        !Array.isArray(data?.questions) ||
        data.questions.length !== 20
      ) {
        throw new Error(
          data?.error ||
            "Could not generate 20 probable interview questions. Please try again."
        );
      }

      const entryId = createProbableQuestionsId();
      const savedEntry = saveProbableQuestionsToHistory({
        id: entryId,
        config: {
          jobTitle: cleanJobTitle,
          companyName: cleanCompanyName,
          experienceLevel,
          difficulty,
          interviewType,
          hasResume,
          fileName: fileName || "",
          hasJobDescription,
          contextSource: data.contextSource || contextSource,
        },
        questions: data.questions,
        createdAt: new Date().toISOString(),
      });

      setHistoryItems(getInterviewHistory());
      setActiveProbableEntry(
        savedEntry || {
          id: entryId,
          kind: "probable_questions",
          config: {
            jobTitle: cleanJobTitle,
            companyName: cleanCompanyName,
            experienceLevel,
            difficulty,
            interviewType,
            hasResume,
            fileName: fileName || "",
            hasJobDescription,
            contextSource: data.contextSource || contextSource,
          },
          questions: data.questions,
          questionCount: 20,
          createdAt: new Date().toISOString(),
        }
      );
    } catch (err) {
      setProbableQuestionsError(
        err instanceof Error
          ? err.message
          : "Could not generate 20 probable interview questions. Please try again."
      );
    } finally {
      setIsGeneratingProbable(false);
      isGeneratingProbableRef.current = false;
    }
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    setError("");

    if (!file) return;

    const validationError = validateResumeFile(file);
    if (validationError) {
      setSelectedFile(null);
      setSelectedText("");
      setSkills([]);
      setSelectedName("");
      setError(validationError);
      return;
    }

    setIsExtracting(true);
    try {
      const extractedText = await extractResumeText(file);
      const resumeId = createResumeId(file);

      setSelectedResumeId(resumeId);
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
    } catch (err) {
      setSelectedFile(null);
      setSelectedText("");
      setSkills([]);
      setSelectedName("");
      setError(
        err instanceof Error ? err.message : "The document could not be read."
      );
    } finally {
      setIsExtracting(false);
    }

    event.target.value = "";
  }

  function handleAnalyzeResume() {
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
    router.push(`/resume-analyzer${queryStr}`);
  }

  function handleStartInterview(event) {
    if (event) event.preventDefault();
    if (isStartingRef.current || isStartingSession) return;

    if (!jobTitle.trim()) {
      setRoleError("Please enter your target job role to continue.");
      const inputEl = document.getElementById("target-job-role");
      if (inputEl) inputEl.focus();
      return;
    }

    isStartingRef.current = true;
    setIsStartingSession(true);
    setRoleError("");

    try {
      let resumeId =
        requestedResumeId || selectedResumeId || getActiveResumeRef()?.resumeId || "";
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

      if (resumeId) {
        setActiveResumeRef({ resumeId, fileName });
      }

      setSharedJobContext({
        resumeId,
        jobTitle: jobTitle.trim(),
        companyName: companyName.trim(),
        jobDescription: jobDescription.trim(),
      });

      const resolvedResumeText =
        selectedText || (resumeId ? getExtractedResumeText(resumeId) : "");
      const hasResume = Boolean(selectedFile || resolvedResumeText || fileName);
      const hasJobDescription = Boolean(jobDescription.trim());

      let contextSource = "General questions for target role";
      if (hasResume && hasJobDescription) {
        contextSource = "Resume & Job Description";
      } else if (hasResume) {
        contextSource = "Resume & Target Role";
      } else if (hasJobDescription) {
        contextSource = "Job Description & Target Role";
      }

      const config = {
        jobTitle: jobTitle.trim(),
        companyName: companyName.trim(),
        jobDescription: jobDescription.trim(),
        experienceLevel,
        difficulty,
        questionCount,
        interviewType,
        naturalFollowUps: true,
        resumeId: resumeId || "",
        fileName: fileName || "",
        hasResume,
        contextSource,
        savedAt: new Date().toISOString(),
      };

      setInterviewSetupConfig(config);

      const sessionId = createInterviewSessionId();
      saveInterviewSession(sessionId, {
        id: sessionId,
        config,
        transcript: [],
        currentQuestion: "",
        currentQuestionNumber: 1,
        isFollowUp: false,
        focusArea: "",
        evaluation: null,
        status: "ready",
        startedAt: new Date().toISOString(),
      });

      router.push(`/interview-practice/session?sessionId=${sessionId}`);

      // Auto-reset starting state after navigation transition starts so the button
      // never remains stuck if the user cancels, aborts, or navigates back.
      setTimeout(() => {
        setIsStartingSession(false);
        isStartingRef.current = false;
      }, 3000);
    } catch (err) {
      console.error("Failed to initialize session:", err);
      setIsStartingSession(false);
      isStartingRef.current = false;
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Bar: Return to Dashboard */}
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
        >
          <span aria-hidden="true">&larr;</span> Back to Dashboard
        </Link>
      </div>

      {/* Page Header with subtle History Icon */}
      <PageHeader
        title={
          activeProbableEntry
            ? "20 Probable Interview Questions"
            : activeView === "history"
            ? "Interview History"
            : "Interview Practice Setup"
        }
        description={
          activeProbableEntry
            ? `Review 20 tailored interview questions for ${activeProbableEntry.config?.jobTitle || "your target role"}.`
            : activeView === "history"
            ? "Review your saved mock interviews and generated 20 probable question lists."
            : "Configure your target role and interview format to begin practicing."
        }
        action={
          <button
            type="button"
            onClick={() =>
              handleSwitchView(activeView === "history" ? "setup" : "history")
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              activeView === "history" && !activeProbableEntry
                ? "border-indigo-600 bg-indigo-50 text-indigo-700 font-semibold"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 shadow-xs"
            }`}
            title="Interview History"
            aria-label="Interview History"
          >
            <svg
              className="h-4 w-4 text-slate-500"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span>
              {activeView === "history" && !activeProbableEntry
                ? "Back to Setup"
                : "History"}
            </span>
          </button>
        }
      />

      {/* VIEW A: 20 Probable Interview Questions Display */}
      {activeProbableEntry ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-indigo-200 bg-gradient-to-b from-indigo-50/50 to-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                  20 Probable Interview Questions
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {activeProbableEntry.config?.jobTitle || "Software Engineer"}
                  {activeProbableEntry.config?.companyName
                    ? ` (${activeProbableEntry.config.companyName})`
                    : ""}
                </h2>
                <p className="text-xs text-slate-600">
                  Source:{" "}
                  <strong className="text-slate-800">
                    {activeProbableEntry.config?.contextSource ||
                      "General questions for target role"}
                  </strong>
                  {activeProbableEntry.config?.fileName
                    ? ` · Resume: ${activeProbableEntry.config.fileName}`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeView === "history" && (
                  <button
                    type="button"
                    onClick={() => setActiveProbableEntry(null)}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    &larr; Back to History
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveProbableEntry(null);
                    if (activeView === "history") {
                      handleSwitchView("setup");
                    }
                  }}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs"
                >
                  Back to Interview Setup
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
                Type:{" "}
                <strong className="text-slate-900">
                  {activeProbableEntry.config?.interviewType || "Mixed interview"}
                </strong>
              </span>
              <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
                Level:{" "}
                <strong className="text-slate-900">
                  {activeProbableEntry.config?.experienceLevel ||
                    "Fresher / Entry Level"}
                </strong>
              </span>
              <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
                Difficulty:{" "}
                <strong className="text-slate-900">
                  {activeProbableEntry.config?.difficulty || "Medium"}
                </strong>
              </span>
              <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800">
                {activeProbableEntry.questions?.length || 20} Questions
              </span>
            </div>
          </div>

          <ol className="space-y-3">
            {(activeProbableEntry.questions || []).map((item, idx) => (
              <li
                key={item.questionNumber || idx + 1}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs flex items-start gap-3.5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700 border border-indigo-100">
                  {item.questionNumber || idx + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {item.category || "General"}
                    </span>
                  </div>
                  <p className="text-sm font-medium leading-relaxed text-slate-900">
                    {item.question}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setActiveProbableEntry(null);
                if (activeView === "history") {
                  handleSwitchView("setup");
                }
              }}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              &larr; Back to Interview Setup
            </button>
          </div>
        </div>
      ) : activeView === "history" ? (
        /* VIEW 1: Interview History with Two Distinct Sections */
        <div className="space-y-6">
          {/* Top Bar with Description and Back to Setup link */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
            <div>
              <p className="text-xs text-slate-500">
                Review your saved mock interviews, evaluation reports, and 20 probable question sets.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSwitchView("setup")}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              <span aria-hidden="true">&larr;</span> Configure new interview
            </button>
          </div>

          {/* SECTION ONE: Saved Interviews */}
          <section
            aria-labelledby="saved-interviews-heading"
            className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 100-6 3 3 0 000 6z"
                    />
                  </svg>
                </div>
                <div>
                  <h2 id="saved-interviews-heading" className="text-sm font-bold text-slate-900">
                    Saved Interviews
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Previously completed or saved mock interview sessions and evaluations.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {savedInterviews.length} {savedInterviews.length === 1 ? "interview" : "interviews"}
              </span>
            </div>

            {savedInterviews.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-700">No saved interviews yet.</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Start a mock interview session to practice your voice answers and generate a comprehensive evaluation report.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchView("setup")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-2xs"
                  >
                    Start Practice Interview
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {savedInterviews.map((item) => {
                  const hasEvaluation =
                    item.evaluation &&
                    typeof item.evaluation.overallScore === "number";
                  const score = hasEvaluation ? item.evaluation.overallScore : null;
                  const recordedDate = formatDateTime(
                    item.completedAt || item.startedAt || item.updatedAt || item.createdAt
                  );
                  const turnCount = Array.isArray(item.transcript)
                    ? item.transcript.length
                    : 0;
                  const isExpanded = expandedTranscriptId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition hover:border-slate-300 hover:bg-slate-50/90 shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-[200px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-sm text-slate-900">
                              {item.config?.jobTitle || "Software Engineer"}
                              {item.config?.companyName
                                ? ` (${item.config.companyName})`
                                : ""}
                            </h3>
                            {hasEvaluation ? (
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                                  score >= 75
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : score >= 60
                                    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                    : "bg-amber-50 text-amber-700 border-amber-200"
                                }`}
                              >
                                Score: {score}/100
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
                                Evaluation: Not generated
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                            {item.config?.interviewType && (
                              <span>{item.config.interviewType}</span>
                            )}
                            {item.config?.experienceLevel && (
                              <span>&middot; {item.config.experienceLevel}</span>
                            )}
                            {item.config?.difficulty && (
                              <span>&middot; {item.config.difficulty}</span>
                            )}
                            <span>
                              &middot; {turnCount} turn{turnCount === 1 ? "" : "s"} recorded
                            </span>
                          </div>

                          {recordedDate && (
                            <p className="text-[11px] text-slate-400">
                              Completed: {recordedDate}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/interview-practice/session?sessionId=${item.id}`}
                            className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-2xs"
                          >
                            {hasEvaluation ? "View Report" : "View Session"}
                          </Link>

                          {turnCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedTranscriptId((prev) =>
                                  prev === item.id ? null : item.id
                                )
                              }
                              className="text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:underline px-1 py-1"
                              aria-expanded={isExpanded}
                            >
                              {isExpanded ? "Hide Preview" : "Quick Preview"}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Expandable Quick Transcript Preview */}
                      {isExpanded && turnCount > 0 && (
                        <div className="mt-3 border-t border-slate-200 pt-3 space-y-2">
                          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                            Spoken Transcript ({turnCount} turns)
                          </p>
                          <div className="max-h-60 overflow-y-auto space-y-2 pr-1 text-xs">
                            {item.transcript.map((turn, tIdx) => (
                              <div
                                key={turn.id || turn.questionNumber || tIdx}
                                className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 shadow-2xs"
                              >
                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-700">
                                  <span>Q{turn.questionNumber || tIdx + 1}:</span>
                                  <span className="text-slate-800 font-medium">
                                    {turn.question}
                                  </span>
                                </div>
                                <div className="text-slate-700 bg-slate-50 rounded p-2 text-xs">
                                  <strong className="text-slate-900 block text-[11px] mb-0.5">
                                    Your Answer:
                                  </strong>
                                  <p className="whitespace-pre-wrap leading-relaxed">
                                    {turn.candidateAnswer || turn.answer || (
                                      <em className="text-slate-400">No answer recorded</em>
                                    )}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* SECTION TWO: Saved Question Lists */}
          <section
            aria-labelledby="saved-questions-heading"
            className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100">
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                    />
                  </svg>
                </div>
                <div>
                  <h2 id="saved-questions-heading" className="text-sm font-bold text-slate-900">
                    Saved Question Lists
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Tailored question banks generated with the 20 Probable Interview Questions feature.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {savedQuestionLists.length} {savedQuestionLists.length === 1 ? "list" : "lists"}
              </span>
            </div>

            {savedQuestionLists.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-700">No saved question lists yet.</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Generate 20 tailored interview questions for your target job role and experience level.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchView("setup")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-600 bg-white px-3.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 shadow-2xs"
                  >
                    Generate 20 Questions
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {savedQuestionLists.map((item) => {
                  const genDate = formatDateTime(
                    item.createdAt || item.completedAt || item.updatedAt
                  );
                  const qCount = Array.isArray(item.questions)
                    ? item.questions.length
                    : item.questionCount || 20;

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition hover:border-slate-300 hover:bg-slate-50/90 shadow-2xs space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-[200px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-sm text-slate-900">
                              {item.config?.jobTitle || "Software Engineer"}
                              {item.config?.companyName
                                ? ` (${item.config.companyName})`
                                : ""}
                            </h3>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                              {qCount} Probable Questions
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                            {item.config?.interviewType && (
                              <span>{item.config.interviewType}</span>
                            )}
                            {item.config?.difficulty && (
                              <span>&middot; {item.config.difficulty} Difficulty</span>
                            )}
                            {item.config?.experienceLevel && (
                              <span>&middot; {item.config.experienceLevel}</span>
                            )}
                            {item.config?.contextSource && (
                              <span>&middot; {item.config.contextSource}</span>
                            )}
                          </div>

                          {genDate && (
                            <p className="text-[11px] text-slate-400">
                              Generated: {genDate}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenSavedProbableQuestions(item.id)}
                            className="rounded-lg border border-indigo-600 bg-white px-3.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 shadow-2xs"
                          >
                            View {qCount} Questions
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* VIEW 2: Interview Setup */
        <div className="space-y-6">
          {/* SECTION 1: Target Role & Resume Context (Unified & Compact) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">Target Role & Context</h2>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="target-job-role" className="block text-xs font-medium text-slate-700">
                  Target job role <span className="text-red-500">*</span>
                </label>
                <input
                  id="target-job-role"
                  type="text"
                  value={jobTitle}
                  aria-invalid={Boolean(roleError)}
                  onChange={(e) => {
                    setJobTitle(e.target.value);
                    if (roleError) setRoleError("");
                  }}
                  className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 outline-none transition focus:ring-2 ${
                    roleError
                      ? "border-red-300 focus:border-red-500 focus:ring-red-200"
                      : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200"
                  }`}
                  placeholder="e.g. Frontend Developer"
                />
                {roleError ? (
                  <p role="alert" className="mt-1 text-xs text-red-600 font-medium">
                    {roleError}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="target-company" className="block text-xs font-medium text-slate-700">
                  Target company (optional)
                </label>
                <input
                  id="target-company"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                  placeholder="e.g. Google, Stripe"
                />
              </div>
            </div>

            {/* Resume Connection Status Strip */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Upload a resume"
            />

            <div className="mt-3">
              {selectedName ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold">{selectedName}</span>
                    <span className="text-emerald-700">
                      · {selectedType}
                      {selectedFile ? ` (${formatFileSize(selectedFile.size)})` : ""} · Ready
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-medium">
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => fileInputRef.current?.click()}
                      className="text-emerald-800 underline hover:text-emerald-950"
                    >
                      {isExtracting ? "Extracting..." : "Change"}
                    </button>
                    <span className="text-emerald-400">|</span>
                    <Link href="/resumes" className="text-emerald-800 hover:underline">
                      My Resumes
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-600">
                  <span>No resume attached (optional). Questions will target your selected role.</span>
                  <div className="flex items-center gap-2 font-medium">
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => fileInputRef.current?.click()}
                      className="text-indigo-600 hover:text-indigo-700"
                    >
                      {isExtracting ? "Extracting..." : "Attach resume"}
                    </button>
                    <span className="text-slate-300">|</span>
                    <Link href="/resumes" className="text-slate-600 hover:underline">
                      My Resumes
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {error ? (
              <p role="alert" className="mt-2 text-xs text-red-600 font-medium">
                {error}
              </p>
            ) : null}

            {/* Optional Job Description (Compact) */}
            <div className="mt-3">
              <label htmlFor="job-description" className="block text-xs font-medium text-slate-700">
                Job description (optional)
              </label>
              <textarea
                id="job-description"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                rows={3}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-5 text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                placeholder="Paste key requirements or posting details to align questions..."
              />
            </div>
          </section>

          {/* SECTION 2: Interview Type (4 Compact Options) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">Interview Type</h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Interview Type">
              {INTERVIEW_TYPES.map((type) => {
                const isSelected = interviewType === type.id;
                return (
                  <button
                    key={type.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setInterviewType(type.id)}
                    className={`flex flex-col text-left rounded-lg p-3 transition outline-none ${
                      isSelected
                        ? "border-2 border-indigo-600 bg-indigo-50/50 shadow-xs"
                        : "border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-slate-900">
                        {type.title}
                      </span>
                      <span
                        className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                          isSelected ? "border-indigo-600 bg-indigo-600" : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSelected ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-1">
                      {type.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* SECTION 3: Experience Level, Difficulty & Question Count */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            {/* Experience Level */}
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Experience Level</h2>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Experience Level">
                {EXPERIENCE_LEVELS.map((level) => {
                  const isSelected = experienceLevel === level.id;
                  return (
                    <button
                      key={level.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setExperienceLevel(level.id)}
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        isSelected
                          ? "border-2 border-indigo-600 bg-indigo-50/50 text-indigo-900 shadow-xs"
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{level.title}</span>
                      <span className="text-[11px] font-normal text-slate-500">
                        {level.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty & Number of Main Questions */}
            <div className="pt-3 border-t border-slate-100 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-900">
                  Difficulty
                </label>
                <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Difficulty">
                  {DIFFICULTY_LEVELS.map((diff) => {
                    const isSelected = difficulty === diff.id;
                    return (
                      <button
                        key={diff.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setDifficulty(diff.id)}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                          isSelected
                            ? "bg-indigo-600 text-white"
                            : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {diff.title}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-900">
                  Main Questions
                </label>
                <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Questions">
                  {QUESTION_COUNTS.map((item) => {
                    const isSelected = questionCount === item.count;
                    return (
                      <button
                        key={item.count}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setQuestionCount(item.count)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          isSelected
                            ? "bg-indigo-600 text-white"
                            : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Target main questions. AI naturally asks 1–2 clarifying follow-ups.
                </p>
              </div>
            </div>
          </section>

          {/* Probable Questions Error Banner */}
          {probableQuestionsError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start justify-between gap-2"
            >
              <span>{probableQuestionsError}</span>
              <button
                type="button"
                onClick={() => setProbableQuestionsError("")}
                className="font-bold text-rose-800"
                aria-label="Dismiss probable questions error"
              >
                &times;
              </button>
            </div>
          ) : null}

          {/* SECTION 4: Actions (Start Interview, 20 Probable Interview Questions, Analyze Resume) */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleStartInterview}
              disabled={
                isStartingSession ||
                isExtracting ||
                isResolvingSavedResume ||
                isGeneratingProbable
              }
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              {isStartingSession ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Starting Interview...</span>
                </>
              ) : (
                <span>Start Interview</span>
              )}
            </button>

            <button
              type="button"
              onClick={handleGenerateProbableQuestions}
              disabled={
                isGeneratingProbable || isExtracting || isResolvingSavedResume
              }
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-600 bg-indigo-50/70 px-4 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              {isGeneratingProbable ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                  <span>Generating 20 Questions...</span>
                </>
              ) : (
                <span>20 Probable Interview Questions</span>
              )}
            </button>

            <button
              type="button"
              onClick={handleAnalyzeResume}
              disabled={
                isExtracting || isResolvingSavedResume || isGeneratingProbable
              }
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Analyze Resume
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
