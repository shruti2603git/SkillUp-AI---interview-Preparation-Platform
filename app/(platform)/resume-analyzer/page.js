import { Suspense } from "react";
import ResumeAnalyzer from "@/components/ResumeAnalyzer";
import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";

export const metadata = {
  title: "Resume Analyzer | SkillUp AI",
};

export default function ResumeAnalyzerPage() {
  return (
    <div>
      <PageHeader
        title="Resume Analyzer"
        description="Select a temporary PDF or DOCX resume and optionally add job details before preparing it for future analysis."
      />

      <PlaceholderNotice>
        No AI model or external service is connected yet. This interface
        prepares the workflow without generating scores, extracted skills, or
        recommendations.
      </PlaceholderNotice>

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
