import { Suspense } from "react";
import InterviewPracticeView from "@/components/InterviewPracticeView";

export const metadata = {
  title: "Interview Practice | SkillUp AI",
};

export default function InterviewPracticePage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
          Loading interview practice...
        </div>
      }
    >
      <InterviewPracticeView />
    </Suspense>
  );
}
