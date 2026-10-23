import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";
import { demoProfile } from "@/lib/mock/dashboard";

export const metadata = {
  title: "Profile & Settings | SkillUp AI",
};

export default function ProfilePage() {
  return (
    <div>
      <PageHeader
        title="Profile & Settings"
        description="Basic profile details and preferences will be managed here in a later phase."
      />

      <PlaceholderNotice>{demoProfile.notice}</PlaceholderNotice>

      <section className="mt-6 max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Display name</span>
          <input
            value={demoProfile.displayName}
            readOnly
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Email</span>
          <input
            value={demoProfile.email}
            readOnly
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Course</span>
          <input
            value={demoProfile.course}
            readOnly
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800"
          />
        </label>
        <button
          type="button"
          disabled
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white opacity-50"
        >
          Save changes
        </button>
      </section>
    </div>
  );
}
