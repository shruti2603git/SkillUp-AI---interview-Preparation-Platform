import Link from "next/link";
import DashboardSummaryCard from "@/components/ui/DashboardSummaryCard";
import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";
import { dashboardSummary } from "@/lib/mock/dashboard";

export const metadata = {
  title: "Dashboard | SkillUp AI",
};

export default function DashboardPage() {
  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="A simple overview of interview and aptitude practice. Values below are labeled sample data for this academic prototype."
      />

      <PlaceholderNotice>{dashboardSummary.notice}</PlaceholderNotice>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {dashboardSummary.cards.map((card) => (
          <DashboardSummaryCard
            key={card.id}
            label={card.label}
            value={card.value}
            hint={card.hint}
          />
        ))}
      </section>

      <section className="mt-6">
        <h2 className="text-base font-semibold text-slate-900">Quick actions</h2>
        <p className="mt-1 text-sm text-slate-500">
          Jump to the next area you want to explore.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {dashboardSummary.quickActions.map((action) => (
            <Link
              key={action.id}
              href={action.href}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              <p className="font-semibold text-slate-900">{action.label}</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {action.description}
              </p>
              <span className="mt-4 inline-block text-sm font-semibold text-indigo-700">
                Explore section
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Recent activity</h2>
        <p className="mt-1 text-sm text-slate-500">
          These items are mock examples so the page does not look empty.
        </p>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-slate-700">
          {dashboardSummary.recentActivity.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
