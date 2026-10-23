import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";
import SectionTabs from "@/components/ui/SectionTabs";

export const metadata = {
  title: "Resume Analyzer | SkillUp AI",
};

export default function ResumeAnalyzerPage() {
  return (
    <div>
      <PageHeader
        title="Resume Analyzer"
        description="Later, you will select a saved resume, optionally add a job description, and click Analyze Resume."
      />

      <PlaceholderNotice>
        Real AI analysis is not connected yet. Use the tabs below to see where
        analysis and history will live. History is kept here, not as a separate
        sidebar item.
      </PlaceholderNotice>

      <div className="mt-6">
        <SectionTabs labels={["Analyze resume", "Analysis history"]}>
          <div className="space-y-3 text-sm leading-6 text-slate-700">
            <p>Planned steps for a later phase:</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Select a resume saved under My Resumes.</li>
              <li>Optionally paste a job description.</li>
              <li>Click Analyze Resume to request feedback.</li>
            </ol>
            <button
              type="button"
              disabled
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white opacity-50"
            >
              Analyze Resume
            </button>
          </div>
          <p className="text-sm leading-6 text-slate-600">
            Past resume analysis reports will appear in this tab. There are no
            saved analyses yet because the analyzer is a placeholder.
          </p>
        </SectionTabs>
      </div>
    </div>
  );
}
