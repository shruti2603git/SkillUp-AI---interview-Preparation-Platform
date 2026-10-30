"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  getFileExtension,
  getFileTypeLabel,
  validateResumeFile,
} from "@/lib/resumeValidation";
import {
  getResumeFile,
  getSessionResumeList,
  removeExtractedResumeText,
  removeResumeFile,
  removeSessionResumeListItem,
  saveSessionResumeList,
  setResumeFile,
} from "@/lib/resumeSession";
import PageHeader from "@/components/ui/PageHeader";

function formatFileSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(date) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(date);
}

function createResumeId(file) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

export default function ResumeManager() {
  const fileInputRef = useRef(null);
  const confirmButtonRef = useRef(null);
  const [resumes, setResumes] = useState([]);
  const [pendingRemovalId, setPendingRemovalId] = useState(null);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    async function hydrateResumes() {
      const stored = getSessionResumeList();
      if (stored.length > 0) {
        const hydrated = stored.map((item) => ({
          ...item,
          file: getResumeFile(item.id) || null,
        }));
        setResumes(hydrated);
      }
    }
    hydrateResumes();
  }, []);

  useEffect(() => {
    if (pendingRemovalId) {
      confirmButtonRef.current?.focus();
    }
  }, [pendingRemovalId]);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && pendingRemovalId) {
        setPendingRemovalId(null);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [pendingRemovalId]);

  // Auto-dismiss resume added/removed status messages after 2 seconds
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      setMessage(null);
    }, 2000);
    return () => clearTimeout(timer);
  }, [message]);

  function handleFileSelection(event) {
    const selectedFiles = Array.from(event.target.files ?? []);
    const errors = [];
    const addedResumes = [];

    selectedFiles.forEach((file) => {
      const validationError = validateResumeFile(file);

      if (validationError) {
        errors.push(`${file.name}: ${validationError}`);
        return;
      }

      const resume = {
        id: createResumeId(file),
        file,
        name: file.name,
        type: getFileTypeLabel(getFileExtension(file.name)),
        size: formatFileSize(file.size),
        dateAdded: formatDate(new Date()),
      };

      if (
        resumes.some((existingResume) => existingResume.id === resume.id) ||
        addedResumes.some((addedResume) => addedResume.id === resume.id)
      ) {
        errors.push(`${file.name}: This resume is already in the list.`);
        return;
      }

      addedResumes.push(resume);
    });

    if (addedResumes.length > 0) {
      addedResumes.forEach((resume) => setResumeFile(resume.id, resume.file));
      setResumes((currentResumes) => {
        const updated = [...currentResumes, ...addedResumes];
        saveSessionResumeList(updated);
        return updated;
      });
      setMessage({
        type: "success",
        text: `${addedResumes.length} resume${addedResumes.length === 1 ? "" : "s"} added for this session.`,
      });
    }

    if (errors.length > 0) {
      setMessage({
        type: "error",
        text: errors.join(" "),
      });
    } else if (addedResumes.length === 0) {
      setMessage({
        type: "error",
        text: "No valid resumes were selected.",
      });
    }

    event.target.value = "";
  }

  function removeResume(resumeId) {
    removeResumeFile(resumeId);
    removeExtractedResumeText(resumeId);
    removeSessionResumeListItem(resumeId);
    setResumes((currentResumes) =>
      currentResumes.filter((resume) => resume.id !== resumeId),
    );
    setPendingRemovalId(null);
    setMessage({
      type: "success",
      text: "Resume removed from this session.",
    });
  }

  function handleOpenPdf(resume) {
    setMessage(null);

    const file = resume.file || getResumeFile(resume.id);

    if (!file || !(file instanceof Blob) || file.size === 0) {
      setMessage({
        type: "error",
        text: `The PDF file "${resume.name}" is no longer available in this browser session. Please re-upload it.`,
      });
      return;
    }

    try {
      const pdfBlob =
        file.type === "application/pdf"
          ? file
          : new Blob([file], { type: "application/pdf" });

      const objectUrl = URL.createObjectURL(pdfBlob);
      let newTab = null;
      try {
        newTab = window.open(objectUrl, "_blank");
      } catch {
        newTab = null;
      }

      const isBlocked =
        !newTab || newTab.closed || typeof newTab.closed === "undefined";

      if (isBlocked) {
        setMessage({
          type: "error",
          text: "Pop-up was blocked. Please allow pop-ups for this site to view the PDF in a new tab.",
        });
      } else {
        try {
          newTab.opener = null;
        } catch {
          // ignore
        }
      }

      setTimeout(() => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
      }, 60000);
    } catch (err) {
      setMessage({
        type: "error",
        text: `Failed to open PDF: ${err?.message || "Unknown error"}`,
      });
    }
  }

  return (
    <div>
      <PageHeader
        title="My Resumes"
        description="Manage resumes for this session to use in Resume Analyzer and Interview Practice. Files stay in your browser memory."
      />

      <section className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
        <p className="text-sm font-medium text-slate-800">Add a resume</p>
        <p className="mt-1 text-sm text-slate-500">
          PDF or DOCX files only, up to 10 MB each. You can select multiple files.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          multiple
          onChange={handleFileSelection}
          className="sr-only"
          aria-label="Choose PDF or DOCX resume files"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
        >
          Upload Resume
        </button>
      </section>

      {message ? (
        <div
          role="status"
          className={`mt-4 rounded-xl border px-4 py-3 text-sm leading-6 ${
            message.type === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <section className="mt-6">
        <h2 className="text-base font-semibold text-slate-900">
          Selected resumes
        </h2>

        {resumes.length === 0 ? (
          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="font-medium text-slate-800">No resumes selected yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Choose a PDF or DOCX file above to see it listed here.
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {resumes.map((resume) => {
              const isPdf =
                getFileExtension(resume.name) === ".pdf" ||
                resume.name.toLowerCase().endsWith(".pdf");

              return (
                <article
                  key={resume.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 pr-0 sm:pr-4">
                      {isPdf ? (
                        <p className="wrap-break-word font-medium">
                          <button
                            type="button"
                            onClick={() => handleOpenPdf(resume)}
                            className="text-left font-medium text-slate-900 transition hover:text-indigo-600 hover:underline focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded cursor-pointer"
                            title={`Open ${resume.name} in a new tab`}
                            aria-label={`Open ${resume.name} in a new tab`}
                          >
                            {resume.name}
                          </button>
                        </p>
                      ) : (
                        <p className="wrap-break-word font-medium text-slate-900">
                          {resume.name}
                        </p>
                      )}
                      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm text-slate-500 sm:grid-cols-3">
                      <div>
                        <dt className="sr-only">File type</dt>
                        <dd>{resume.type}</dd>
                      </div>
                      <div>
                        <dt className="sr-only">File size</dt>
                        <dd>{resume.size}</dd>
                      </div>
                      <div>
                        <dt className="sr-only">Date added</dt>
                        <dd>Added {resume.dateAdded}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                    <Link
                      href={{
                        pathname: "/resume-analyzer",
                        query: {
                          resumeId: resume.id,
                          fileName: resume.name,
                        },
                      }}
                      className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 whitespace-nowrap"
                    >
                      Analyze Resume
                    </Link>
                    <Link
                      href={{
                        pathname: "/interview-practice",
                        query: {
                          resumeId: resume.id,
                          fileName: resume.name,
                        },
                      }}
                      className="rounded-lg border border-indigo-600 bg-white px-3 py-2 text-sm font-semibold text-indigo-600 transition hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 whitespace-nowrap"
                    >
                      Take Interview
                    </Link>
                    {pendingRemovalId === resume.id ? (
                      <div
                        role="alertdialog"
                        aria-labelledby={`remove-title-${resume.id}`}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 whitespace-nowrap"
                      >
                        <span
                          id={`remove-title-${resume.id}`}
                          className="text-sm font-semibold text-slate-900"
                        >
                          Remove this resume?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPendingRemovalId(null)}
                            className="rounded-lg px-2.5 py-1 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                          >
                            Cancel
                          </button>
                          <button
                            ref={confirmButtonRef}
                            type="button"
                            onClick={() => removeResume(resume.id)}
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-sm font-semibold text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2"
                          >
                            Remove resume
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingRemovalId(resume.id)}
                        className="rounded-lg px-3 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 whitespace-nowrap"
                        aria-label={`Remove ${resume.name}`}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        )}
      </section>
    </div>
  );
}
