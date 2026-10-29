import { Suspense } from "react";
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import ResumeAnalysisHistoryView from "@/components/ResumeAnalysisHistoryView";

export const metadata = {
  title: "Resume Analysis History | SkillUp AI",
  description:
    "Review previously completed ATS analyses, feedback, and score breakdowns.",
};

export default function ResumeAnalysisHistoryPage() {
  return (
    <div>
      <PageHeader
        title="Resume Analysis History"
        description="Review previously completed ATS resume analyses and evaluations."
        action={
          <Link
            href="/resume-analyzer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            title="Back to Resume Analyzer"
          >
            <span aria-hidden="true">&larr;</span>
            <span>Back to Analyzer</span>
          </Link>
        }
      />

      <div className="mt-6">
        <Suspense
          fallback={
            <div className="flex min-h-[300px] items-center justify-center rounded-xl border border-slate-200 bg-white p-8">
              <div className="flex flex-col items-center gap-3">
                <div className="h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
                <p className="text-sm font-medium text-slate-600">
                  Loading analysis history...
                </p>
              </div>
            </div>
          }
        >
          <ResumeAnalysisHistoryView />
        </Suspense>
      </div>
    </div>
  );
}
