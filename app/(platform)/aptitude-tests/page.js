import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";
import SectionTabs from "@/components/ui/SectionTabs";

export const metadata = {
  title: "Aptitude Tests | SkillUp AI",
};

export default function AptitudeTestsPage() {
  return (
    <div>
      <PageHeader
        title="Aptitude Tests"
        description="This section will later let you choose a test, attempt questions, and review past attempts."
      />

      <PlaceholderNotice>
        Test selection and scoring are not implemented yet. Past attempts will
        appear in this section, not as a separate sidebar item.
      </PlaceholderNotice>

      <div className="mt-6">
        <SectionTabs labels={["Available tests", "Past attempts"]}>
          <div className="space-y-3 text-sm leading-6 text-slate-700">
            <p>Example test categories that will be added later:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Quantitative aptitude</li>
              <li>Logical reasoning</li>
              <li>Verbal ability</li>
            </ul>
            <button
              type="button"
              disabled
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white opacity-50"
            >
              Start aptitude test
            </button>
          </div>
          <p className="text-sm leading-6 text-slate-600">
            Previous aptitude attempts and scores will be shown here. No real
            attempts are stored in this phase.
          </p>
        </SectionTabs>
      </div>
    </div>
  );
}
