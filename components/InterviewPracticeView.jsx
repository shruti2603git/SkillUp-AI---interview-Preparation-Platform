"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";
import SectionTabs from "@/components/ui/SectionTabs";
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
  getResumeFile,
  getSharedJobContext,
  setActiveResumeRef,
  setExtractedResumeText,
  setResumeFile,
  setSharedJobContext,
} from "@/lib/resumeSession";
import { extractSkills } from "@/lib/resumeSkills";

function formatFileSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function InterviewPracticeView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fileInputRef = useRef(null);

  const requestedResumeId = searchParams.get("resumeId");
  const requestedFileName = searchParams.get("fileName");
  const urlJobTitle = searchParams.get("jobTitle") || "";
  const urlCompanyName = searchParams.get("companyName") || "";

  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedText, setSelectedText] = useState("");
  const [skills, setSkills] = useState([]);
  const [selectedName, setSelectedName] = useState(requestedFileName ?? "");
  const [selectedType, setSelectedType] = useState(() =>
    requestedFileName ? getFileTypeLabel(getFileExtension(requestedFileName)) : ""
  );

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

  const [error, setError] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [isResolvingSavedResume, setIsResolvingSavedResume] = useState(
    Boolean(requestedResumeId)
  );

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

  return (
    <div>
      <PageHeader
        title="Interview Practice"
        description="Practice targeted interview questions based on your resume and job description, or explore role-based mock interviews."
      />

      <PlaceholderNotice>
        Interview setup, active AI mock interview simulation, and performance
        reports are under active development. You can configure your target role
        and resume below to prepare your interview session context.
      </PlaceholderNotice>

      <div className="mt-6">
        <SectionTabs labels={["Interview setup", "Interview history"]}>
          {/* Tab 1: Interview setup */}
          <div className="space-y-6">
            {/* 1. Resume Context */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Selected resume
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Your resume context is shared between Resume Analyzer and
                    Interview Practice.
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
                  selected, but the local file is no longer in memory. Choose it
                  again below to reload text.
                </div>
              ) : null}

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Choose a PDF or DOCX resume for interview practice"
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
                      : "Attach resume"}
                </button>
                <Link
                  href="/resumes"
                  className="inline-flex rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                >
                  Choose from My Resumes
                </Link>
              </div>

              {selectedName ? (
                <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
                  <p className="font-semibold wrap-break-word">{selectedName}</p>
                  <p className="text-xs text-emerald-700">
                    {selectedType}
                    {selectedFile ? ` · ${formatFileSize(selectedFile.size)}` : ""}
                    {selectedText
                      ? " · Text extracted and ready for interview context"
                      : " · Attached"}
                  </p>
                </div>
              ) : (
                <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-sm text-slate-500">
                  No resume attached yet (optional). You can attach a resume to
                  receive role- and project-specific interview questions.
                </div>
              )}

              {selectedText ? (
                <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <summary className="cursor-pointer text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                    View extracted resume text
                  </summary>
                  <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap font-sans text-xs leading-5 text-slate-600">
                    {selectedText}
                  </pre>
                </details>
              ) : null}

              {skills.length > 0 ? (
                <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50 p-3">
                  <h3 className="text-xs font-semibold text-indigo-900">
                    Skills detected for interview questioning
                  </h3>
                  <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Detected skills">
                    {skills.map((skill) => (
                      <li
                        key={skill}
                        className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-indigo-800 ring-1 ring-indigo-200"
                      >
                        {skill}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {error ? (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800"
                >
                  {error}
                </p>
              ) : null}
            </section>

            {/* 2. Target Job / Role Details */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">
                Target job details
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Specify your target position to focus your mock interview
                questions. Any changes carry over to Resume Analyzer.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-700">
                  Target job title
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                    placeholder="e.g. Software Engineer"
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Company name
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                    placeholder="e.g. Example Technologies"
                  />
                </label>
              </div>

              <label className="mt-4 block text-sm font-medium text-slate-700">
                Job description
                <textarea
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  rows={5}
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal leading-6 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                  placeholder="Paste a job posting or key requirements here (optional)"
                />
              </label>

              {/* Action buttons */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleAnalyzeResume}
                  disabled={isExtracting || isResolvingSavedResume}
                  className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                >
                  Analyze Resume
                </button>

                <button
                  type="button"
                  disabled
                  className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white opacity-50 cursor-not-allowed"
                  title="Mock interview simulation is planned for the next phase"
                >
                  Start mock interview
                </button>
              </div>
            </section>
          </div>

          {/* Tab 2: Interview history */}
          <div className="space-y-3">
            <p className="text-sm leading-6 text-slate-600">
              Completed interviews, audio recordings, and performance reports
              will be listed here once interview sessions are conducted. This
              history tab is a placeholder for now.
            </p>
          </div>
        </SectionTabs>
      </div>
    </div>
  );
}
