import PageHeader from "@/components/ui/PageHeader";
import PlaceholderNotice from "@/components/ui/PlaceholderNotice";

export const metadata = {
  title: "My Resumes | SkillUp AI",
};

const sampleResumes = [
  { id: "1", name: "Demo_Resume_Software.pdf", updated: "Sample file name only" },
  { id: "2", name: "Demo_Resume_Internship.docx", updated: "Sample file name only" },
];

export default function ResumesPage() {
  return (
    <div>
      <PageHeader
        title="My Resumes"
        description="This page will later let you upload, view, and reuse resume files for interviews and analysis."
      />

      <PlaceholderNotice>
        File upload and storage are not implemented yet. The list below is sample
        content so you can see how saved resumes will appear later.
      </PlaceholderNotice>

      <section className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
        <p className="text-sm font-medium text-slate-800">Upload a resume</p>
        <p className="mt-1 text-sm text-slate-500">
          The upload button is disabled in Phase 2. Cloud storage will be added later.
        </p>
        <button
          type="button"
          disabled
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white opacity-50"
        >
          Upload resume
        </button>
      </section>

      <section className="mt-6 space-y-3">
        {sampleResumes.map((resume) => (
          <article
            key={resume.id}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <p className="font-medium text-slate-900">{resume.name}</p>
            <p className="mt-1 text-sm text-slate-500">{resume.updated}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
