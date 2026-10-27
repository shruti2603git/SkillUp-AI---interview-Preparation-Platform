"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

function subscribeReducedMotion(callback) {
  if (typeof window === "undefined") return () => {};
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  mediaQuery.addEventListener?.("change", callback);
  return () => mediaQuery.removeEventListener?.("change", callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

export default function ResumeAnalysisLoading({ hasJobContext = false, jobTitle = "" }) {
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const messages = useMemo(() => {
    if (hasJobContext) {
      const roleTarget = jobTitle?.trim()
        ? `Matching your profile to ${jobTitle.trim()}`
        : "Matching your profile to the target role";
      return [
        "Preparing your resume for analysis",
        "Reviewing your skills and experience",
        roleTarget,
        "Preparing your scores and recommendations",
        "Finalizing your analysis report",
      ];
    }
    return [
      "Preparing your resume for analysis",
      "Reviewing your skills and experience",
      "Evaluating structure, formatting, and impact",
      "Preparing your scores and recommendations",
      "Finalizing your analysis report",
    ];
  }, [hasJobContext, jobTitle]);

  const [messageIndex, setMessageIndex] = useState(0);
  const [dotCount, setDotCount] = useState(1);

  useEffect(() => {
    // 1. Rotate informational messages every 2.5 seconds
    const messageTimer = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % messages.length);
    }, 2500);

    // 2. Animate trailing dots every 450ms (only if reduced motion is disabled)
    let dotTimer = null;
    if (!prefersReducedMotion) {
      dotTimer = setInterval(() => {
        setDotCount((prev) => (prev % 3) + 1);
      }, 450);
    }

    return () => {
      clearInterval(messageTimer);
      if (dotTimer) clearInterval(dotTimer);
    };
  }, [messages.length, prefersReducedMotion]);

  const currentMessage = messages[messageIndex] ?? messages[0];
  const dots = prefersReducedMotion ? "..." : ".".repeat(dotCount);

  return (
    <section
      role="status"
      aria-label="Resume analysis in progress"
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex items-center gap-3.5">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100"
          aria-hidden="true"
        >
          <svg
            className="h-5 w-5 animate-spin motion-reduce:animate-none"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="3.5"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
            />
          </svg>
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-slate-900">
            Analyzing your resume
          </h2>

          {/* Accessible screen reader announcement (updates only on message rotation, never on dot ticks) */}
          <div className="sr-only" aria-live="polite" aria-atomic="true">
            {currentMessage}...
          </div>

          {/* Visual rotating message with fixed-width dots container */}
          <p
            aria-hidden="true"
            className="mt-0.5 text-sm font-medium text-indigo-700 transition-opacity"
          >
            <span>{currentMessage}</span>
            <span className="inline-block w-6 text-left">{dots}</span>
          </p>
        </div>
      </div>

      {/* Indeterminate progress bar */}
      <div className="mt-5">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full w-2/5 rounded-full bg-indigo-600 animate-indeterminate motion-reduce:animate-none motion-reduce:w-full" />
        </div>
      </div>

      {/* Informative timing hint */}
      <div className="mt-3.5 flex flex-col gap-1 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <span>
          This usually takes 10–20 seconds while our AI evaluates ATS compatibility, skills, and impact.
        </span>
        <span className="text-slate-400">Please keep this page open</span>
      </div>
    </section>
  );
}
