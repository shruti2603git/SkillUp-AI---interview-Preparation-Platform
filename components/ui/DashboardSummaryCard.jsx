export default function DashboardSummaryCard({ label, value, hint }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      {hint ? <p className="mt-2 text-xs font-medium uppercase tracking-wide text-indigo-600">{hint}</p> : null}
    </article>
  );
}
