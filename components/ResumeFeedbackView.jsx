"use client";

import Summary from "./resume/Summary";
import ATS from "./resume/ATS";
import Details from "./resume/Details";

export default function ResumeFeedbackView({ feedback, isMock }) {
  if (!feedback) return null;

  return (
    <section aria-live="polite" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-slate-900">Resume Review</h2>
        {isMock ? (
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
            Development mock mode — not a live AI call
          </span>
        ) : (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200">
            Analysis complete
          </span>
        )}
      </div>

      <div className="flex flex-col gap-6 animate-in fade-in duration-700">
        <Summary feedback={feedback} />
        <ATS
          score={feedback.ATS?.score || 0}
          suggestions={feedback.ATS?.tips || []}
        />
        <Details feedback={feedback} />
      </div>
    </section>
  );
}
