"use client";

import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import {
  getFileExtension,
  getFileTypeLabel,
  validateResumeFile,
} from "@/lib/resumeValidation";

function formatFileSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ResumeAnalyzer() {
  const fileInputRef = useRef(null);
  const searchParams = useSearchParams();
  const requestedFileName = searchParams.get("fileName");
  const [selectedFile, setSelectedFile] = useState(null);
  const [jobTitle, setJobTitle] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [error, setError] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    setError("");
    setHasSubmitted(false);

    if (!file) {
      return;
    }

    const validationError = validateResumeFile(file);

    if (validationError) {
      setSelectedFile(null);
      setError(validationError);
    } else {
      setSelectedFile(file);
    }

    event.target.value = "";
  }

  function resetAnalyzer() {
    setSelectedFile(null);
    setJobTitle("");
    setCompanyName("");
    setJobDescription("");
    setError("");
    setHasSubmitted(false);
  }

  function handleSubmit(event) {
    event.preventDefault();
    setHasSubmitted(false);

    if (!selectedFile) {
      setError("Choose a PDF or DOCX resume before analyzing.");
      fileInputRef.current?.focus();
      return;
    }

    setError("");
    setIsAnalyzing(true);

    window.setTimeout(() => {
      setIsAnalyzing(false);
      setHasSubmitted(true);
    }, 700);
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

        {requestedFileName && !selectedFile ? (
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
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
        >
          {selectedFile ? "Change resume" : "Choose resume"}
        </button>

        {selectedFile ? (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
            <p className="font-semibold wrap-break-word">{selectedFile.name}</p>
            <p>
              {getFileTypeLabel(getFileExtension(selectedFile.name))} ·{" "}
              {formatFileSize(selectedFile.size)}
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
          Add a job posting if you want to prepare for future match insights.
          All fields are optional.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Job title
            <input
              type="text"
              value={jobTitle}
              onChange={(event) => setJobTitle(event.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              placeholder="e.g. Software Engineer"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Company name
            <input
              type="text"
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              placeholder="e.g. Example Technologies"
            />
          </label>
        </div>

        <label className="mt-4 block text-sm font-medium text-slate-700">
          Job description
          <textarea
            value={jobDescription}
            onChange={(event) => setJobDescription(event.target.value)}
            rows={7}
            className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal leading-6 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
            placeholder="Paste a job posting here (optional)"
          />
        </label>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={isAnalyzing}
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            {isAnalyzing ? "Preparing analysis..." : "Analyze Resume"}
          </button>
          {selectedFile ? (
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

      {hasSubmitted ? (
        <section
          aria-live="polite"
          className="rounded-xl border border-indigo-100 bg-indigo-50 p-5 text-sm leading-6 text-indigo-900"
        >
          <h2 className="font-semibold">Analysis results</h2>
          <p className="mt-1">
            Resume analysis is not enabled yet. This area will later show a
            resume summary, identified skills, strengths, improvement
            suggestions, and job-description match insights when provided.
          </p>
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">Analysis results</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Submit a selected resume to prepare this results area. No scores,
            extracted skills, or recommendations are generated in Phase 4.
          </p>
        </section>
      )}
    </div>
  );
}
