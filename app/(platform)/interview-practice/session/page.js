import { Suspense } from "react";
import InterviewSessionView from "@/components/interview/InterviewSessionView";

export const metadata = {
  title: "Live Voice Interview Session | SkillUp AI",
};

export default function InterviewSessionPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[400px] items-center justify-center rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
            <p className="text-sm font-medium text-slate-600">Loading live interview session...</p>
          </div>
        </div>
      }
    >
      <InterviewSessionView />
    </Suspense>
  );
}
