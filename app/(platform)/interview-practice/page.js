import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";
import SectionTabs from "@/components/ui/SectionTabs";

export const metadata = {
  title: "Interview Practice | SkillUp AI",
};

export default function InterviewPracticePage() {
  return (
    <div>
      <PageHeader
        title="Interview Practice"
        description="This section will later cover interview setup, the live mock interview, and the report after you finish."
      />

      <PlaceholderNotice>
        Interview setup, the active interview, and the report are not built yet.
        Interview history will stay in this section instead of a separate sidebar
        item.
      </PlaceholderNotice>

      <div className="mt-6">
        <SectionTabs labels={["Interview setup", "Interview history"]}>
          <div className="space-y-3 text-sm leading-6 text-slate-700">
            <p>
              In a later phase you will choose a role, resume, and interview
              settings, then start a mock interview from this page.
            </p>
            <button
              type="button"
              disabled
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white opacity-50"
            >
              Start mock interview
            </button>
          </div>
          <p className="text-sm leading-6 text-slate-600">
            Completed interviews and reports will be listed here. This history
            tab is a placeholder for now.
          </p>
        </SectionTabs>
      </div>
    </div>
  );
}
