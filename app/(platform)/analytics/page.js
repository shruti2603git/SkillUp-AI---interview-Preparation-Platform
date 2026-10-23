import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";

export const metadata = {
  title: "Performance Analytics | SkillUp AI",
};

export default function AnalyticsPage() {
  return (
    <div>
      <PageHeader
        title="Performance Analytics"
        description="This page will later show trends across mock interviews and aptitude attempts."
      />

      <PlaceholderNotice>
        Charts and real performance claims are not included yet. This screen is a
        layout placeholder only.
      </PlaceholderNotice>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Interview trends
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Interview scores over time will appear here after interview reports
            are implemented.
          </p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Aptitude trends
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Aptitude accuracy by topic will appear here after tests and attempts
            are implemented.
          </p>
        </article>
      </section>
    </div>
  );
}
