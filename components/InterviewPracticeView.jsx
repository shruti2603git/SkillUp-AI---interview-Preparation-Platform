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
import { extractSkills } from "@/lib/resumeSkills";

function formatFileSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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

const QUESTION_COUNTS = [
  { count: 5, label: "5 Questions", hint: "~15 min" },
  { count: 8, label: "8 Questions", hint: "~25 min" },
  { count: 10, label: "10 Questions", hint: "~40 min" },
];

export default function InterviewPracticeView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fileInputRef = useRef(null);

  const requestedResumeId = searchParams.get("resumeId");
  const requestedFileName = searchParams.get("fileName");
  const urlJobTitle = searchParams.get("jobTitle") || "";
  const urlCompanyName = searchParams.get("companyName") || "";

  // Active view: "setup" (default) or "history"
  const [activeView, setActiveView] = useState("setup");

  // 1. Resume state
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedText, setSelectedText] = useState("");
  const [skills, setSkills] = useState([]);
  const [selectedName, setSelectedName] = useState(requestedFileName ?? "");
  const [selectedType, setSelectedType] = useState(() =>
    requestedFileName ? getFileTypeLabel(getFileExtension(requestedFileName)) : ""
  );

  // 2. Job context state
  const [jobTitle, setJobTitle] = useState(() => {
    if (urlJobTitle) return urlJobTitle;
    const shared = getSharedJobContext(requestedResumeId);
    return shared?.jobTitle || "";
  });

  const [companyName, setCompanyName] = useState(() => {
    if (urlCompanyName) return urlCompanyName;
    const shared = getSharedJobContext(requestedResumeId);
    return shared?.companyName || "";
  });

  const [jobDescription, setJobDescription] = useState(() => {
    const shared = getSharedJobContext(requestedResumeId);
    return shared?.jobDescription || "";
  });

  // 3. Interview configuration state
  const [interviewType, setInterviewType] = useState(() => {
    const saved = getInterviewSetupConfig();
    return saved?.interviewType || "Mixed interview";
  });

  const [experienceLevel, setExperienceLevel] = useState(() => {
    const saved = getInterviewSetupConfig();
    return saved?.experienceLevel || "Fresher / Entry Level";
  });

  const [difficulty, setDifficulty] = useState(() => {
    const saved = getInterviewSetupConfig();
    return saved?.difficulty || "Medium";
  });

  const [questionCount, setQuestionCount] = useState(() => {
    const saved = getInterviewSetupConfig();
    return saved?.questionCount || 5;
  });

  // 4. UI status & error state
  const [error, setError] = useState("");
  const [roleError, setRoleError] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [isResolvingSavedResume, setIsResolvingSavedResume] = useState(
    Boolean(requestedResumeId)
  );
  const [isSetupSaved, setIsSetupSaved] = useState(false);
  const [savedConfig, setSavedConfig] = useState(null);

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

      // 3. Hydrate saved configuration if available
      const savedConfig = getInterviewSetupConfig();
      if (savedConfig) {
        if (savedConfig.experienceLevel) setExperienceLevel(savedConfig.experienceLevel);
        if (savedConfig.difficulty) setDifficulty(savedConfig.difficulty);
        if (savedConfig.questionCount) setQuestionCount(savedConfig.questionCount);
        if (savedConfig.interviewType) setInterviewType(savedConfig.interviewType);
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
  }, [requestedResumeId, requestedFileName, urlJobTitle, urlCompanyName]);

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

    if (!jobTitle.trim()) {
      setRoleError("Please enter your target job role to continue.");
      const inputEl = document.getElementById("target-job-role");
      if (inputEl) inputEl.focus();
      return;
    }

    setRoleError("");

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

    if (resumeId) {
      setActiveResumeRef({ resumeId, fileName });
    }

    setSharedJobContext({
      resumeId,
      jobTitle: jobTitle.trim(),
      companyName: companyName.trim(),
      jobDescription: jobDescription.trim(),
    });

    const hasResume = Boolean(selectedFile || selectedText || fileName);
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
    setSavedConfig(config);
    setIsSetupSaved(true);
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
        title={activeView === "history" ? "Interview History" : "Interview Practice Setup"}
        description={
          activeView === "history"
            ? "View your completed interviews, audio recordings, and performance reports."
            : "Configure your target role and interview format to begin practicing."
        }
        action={
          <button
            type="button"
            onClick={() => setActiveView((v) => (v === "history" ? "setup" : "history"))}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              activeView === "history"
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
            <span>{activeView === "history" ? "Back to Setup" : "History"}</span>
          </button>
        }
      />

      {/* VIEW 1: Interview History (Placeholder view preserved) */}
      {activeView === "history" ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Past Interviews</h2>
            <button
              type="button"
              onClick={() => setActiveView("setup")}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              &larr; Configure new interview
            </button>
          </div>
          <p className="text-sm leading-6 text-slate-600">
            Completed interviews, audio recordings, and performance reports will be listed here once interview sessions are conducted. This history view is a placeholder for now.
          </p>
        </div>
      ) : (
        /* VIEW 2: Interview Setup */
        <div className="space-y-6">
          {/* Confirmation / In-Progress Banner when setup is saved */}
          {isSetupSaved && savedConfig ? (
            <div
              role="region"
              aria-label="Interview configuration summary"
              className="rounded-xl border border-indigo-200 bg-gradient-to-b from-indigo-50/50 to-white p-5 shadow-xs"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                    <span>✓ Setup Ready</span>
                  </div>
                  <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                    Interview Configuration Saved
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Live interview simulation is in active development. Your setup is saved in this session and ready for the next phase.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSetupSaved(false)}
                  className="self-start rounded-lg px-3 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-300 transition hover:bg-indigo-50"
                >
                  Edit setup
                </button>
              </div>

              {/* Summary grid */}
              <div className="mt-4 grid gap-3 rounded-lg border border-indigo-100 bg-white p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="text-slate-500 font-medium">Role</span>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {savedConfig.jobTitle}
                    {savedConfig.companyName ? ` (${savedConfig.companyName})` : ""}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Interview Type</span>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {savedConfig.interviewType}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Level & Difficulty</span>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {savedConfig.experienceLevel} · {savedConfig.difficulty}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Questions & Source</span>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {savedConfig.questionCount} questions · {savedConfig.contextSource}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleAnalyzeResume}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                >
                  Analyze Resume with this context
                </button>
                <Link
                  href="/dashboard"
                  className="rounded-lg px-3.5 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                >
                  Dashboard
                </Link>
              </div>
            </div>
          ) : null}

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

          {/* SECTION 4: Actions (Start Interview Prominently Displayed) */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleStartInterview}
              disabled={isExtracting || isResolvingSavedResume}
              className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Start Interview
            </button>

            <button
              type="button"
              onClick={handleAnalyzeResume}
              disabled={isExtracting || isResolvingSavedResume}
              className="rounded-xl border border-indigo-600 bg-white px-4 py-2.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Analyze Resume
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
