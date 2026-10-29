import { Suspense } from "react";
import Link from "next/link";
import ResumeAnalyzer from "@/components/ResumeAnalyzer";
import PageHeader from "@/components/ui/PageHeader";

export const metadata = {
  title: "Resume Analyzer | SkillUp AI",
};

export default function ResumeAnalyzerPage() {
  return (
    <div>
      <PageHeader
        title="Resume Analyzer"
        description="Upload a PDF or DOCX resume and optionally add job details to evaluate ATS alignment, skills, and actionable improvements."
        action={
          <Link
            href="/resume-analyzer/history"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            title="Resume Analysis History"
            aria-label="Resume Analysis History"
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
            <span>History</span>
          </Link>
        }
      />

      <div className="mt-6">
        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
              Loading resume analyzer...
            </div>
          }
        >
          <ResumeAnalyzer />
        </Suspense>
      </div>
    </div>
  );
}
