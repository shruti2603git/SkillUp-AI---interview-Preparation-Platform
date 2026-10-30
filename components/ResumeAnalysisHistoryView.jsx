"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  getResumeAnalysisHistory,
  getResumeAnalysisById,
} from "@/lib/resumeSession";
import ResumeFeedbackView from "@/components/ResumeFeedbackView";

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

export default function ResumeAnalysisHistoryView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("id");

  const [historyItems, setHistoryItems] = useState([]);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [loadError, setLoadError] = useState("");

  // Hydrate history from sessionStorage on client mount
  useEffect(() => {
    let isCurrent = true;

    async function loadHistory() {
      try {
        const items = getResumeAnalysisHistory();
        if (!isCurrent) return;
        setHistoryItems(items);

        if (requestedId) {
          const match =
            items.find((item) => item.id === requestedId) ||
            getResumeAnalysisById(requestedId);
          if (match && match.feedback) {
            setSelectedEntry(match);
          } else {
            setLoadError("The requested resume analysis could not be found.");
          }
        }
      } catch {
        if (isCurrent) {
          setLoadError("Failed to load resume analysis history.");
        }
      }
    }

    loadHistory();

    return () => {
      isCurrent = false;
    };
  }, [requestedId]);

  function handleSelectEntry(entry) {
    if (!entry || !entry.feedback) return;
    setLoadError("");
    setSelectedEntry(entry);
    router.push(`/resume-analyzer/history?id=${encodeURIComponent(entry.id)}`);
  }

  function handleBackToHistory() {
    setSelectedEntry(null);
    setLoadError("");
    router.push("/resume-analyzer/history");
  }

  // VIEW 1: Displaying a specific saved analysis result
  if (selectedEntry && selectedEntry.feedback) {
    const atsScore =
      selectedEntry.atsScore ??
      selectedEntry.feedback.ATS?.score ??
      selectedEntry.feedback.overallScore ??
      0;
    const dateFormatted = formatDateTime(selectedEntry.analyzedAt);

    return (
      <div className="space-y-6">
        {/* Navigation & Return Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={handleBackToHistory}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 transition hover:text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
          >
            <span aria-hidden="true">&larr;</span> Back to Resume Analysis History
          </button>
        </div>

        {/* Selected Analysis Context Card */}
        <div className="rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 p-5 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                Saved Resume Analysis
              </span>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                {selectedEntry.fileName || "Resume.pdf"}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-bold border ${
                  atsScore >= 75
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : atsScore >= 60
                    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                    : "bg-amber-50 text-amber-700 border-amber-200"
                }`}
              >
                ATS Score: {atsScore}/100
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
            {dateFormatted && (
              <p>
                Analyzed on:{" "}
                <strong className="text-slate-800">{dateFormatted}</strong>
              </p>
            )}
            {selectedEntry.lastUsedAt &&
              selectedEntry.lastUsedAt !== selectedEntry.analyzedAt && (
                <p>
                  Last accessed:{" "}
                  <strong className="text-slate-800">
                    {formatDateTime(selectedEntry.lastUsedAt)}
                  </strong>
                </p>
              )}
            {selectedEntry.jobTitle && (
              <p>
                Target Role:{" "}
                <strong className="text-slate-800">
                  {selectedEntry.jobTitle}
                  {selectedEntry.companyName
                    ? ` (${selectedEntry.companyName})`
                    : ""}
                </strong>
              </p>
            )}
            {selectedEntry.isMock && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                Mock Mode Analysis
              </span>
            )}
          </div>
        </div>

        {/* Full Analysis Feedback View (Reused Component) */}
        <ResumeFeedbackView
          feedback={selectedEntry.feedback}
          isMock={selectedEntry.isMock}
        />

        <div className="pt-2">
          <button
            type="button"
            onClick={handleBackToHistory}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs"
          >
            &larr; Return to History
          </button>
        </div>
      </div>
    );
  }

  // VIEW 2: List of all saved analyses
  return (
    <div className="space-y-6">

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-center justify-between gap-2"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setLoadError("")}
            className="font-bold text-rose-800"
          >
            &times;
          </button>
        </div>
      )}

      {historyItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
          </div>
          <p className="text-sm font-semibold text-slate-700">
            No resume analyses yet. Analyze a resume to see your results here.
          </p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Upload a resume in the Resume Analyzer to evaluate ATS score, strengths, and role-specific keywords.
          </p>
          <div className="pt-2">
            <Link
              href="/resume-analyzer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Analyze Resume
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Saved Analyses ({historyItems.length})
            </h2>
          </div>

          <div className="space-y-3">
            {historyItems.map((item) => {
              const atsScore =
                typeof item.atsScore === "number"
                  ? item.atsScore
                  : typeof item.feedback?.ATS?.score === "number"
                  ? item.feedback.ATS.score
                  : typeof item.feedback?.overallScore === "number"
                  ? item.feedback.overallScore
                  : null;

              const analyzedDate = formatDateTime(item.analyzedAt);

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 hover:shadow-sm"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-base text-slate-900 truncate">
                          {item.fileName || "Resume.pdf"}
                        </h3>
                        {item.isMock ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
                            Mock Mode
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            ATS Score:
                          </span>
                          {atsScore !== null ? (
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                                atsScore >= 75
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : atsScore >= 60
                                  ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {atsScore}/100
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                              N/A
                            </span>
                          )}
                        </div>

                        {item.jobTitle && (
                          <span className="text-xs text-slate-500">
                            &middot; Target Role:{" "}
                            <strong className="text-slate-700">
                              {item.jobTitle}
                            </strong>
                            {item.companyName ? ` (${item.companyName})` : ""}
                          </span>
                        )}
                      </div>

                      {analyzedDate && (
                        <p className="text-xs text-slate-500">
                          Analyzed on: {analyzedDate}
                        </p>
                      )}
                      {item.lastUsedAt &&
                        item.lastUsedAt !== item.analyzedAt && (
                          <p className="text-xs text-slate-500">
                            Last accessed: {formatDateTime(item.lastUsedAt)}
                          </p>
                        )}
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSelectEntry(item)}
                        className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                      >
                        View Analysis
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
