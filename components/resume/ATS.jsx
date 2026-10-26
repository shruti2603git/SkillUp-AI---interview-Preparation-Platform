import { AtsBadgeIcon, CheckIcon, WarningIcon } from "./Icons";

export default function ATS({ score = 0, suggestions = [] }) {
  const gradientClass =
    score > 69
      ? "from-emerald-50 border-emerald-200"
      : score > 49
        ? "from-amber-50 border-amber-200"
        : "from-rose-50 border-rose-200";

  return (
    <div
      className={`rounded-2xl border shadow-sm w-full bg-gradient-to-b ${gradientClass} to-white p-6 flex flex-col gap-4`}
    >
      <div className="flex flex-row gap-4 items-center">
        <AtsBadgeIcon score={score} />
        <p className="text-base font-semibold text-slate-900">
          ATS Score — {score}/100
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="font-semibold text-xl text-slate-900">
          How well does your resume pass through Applicant Tracking Systems?
        </h3>
        <p className="text-base text-slate-600">
          Your resume was scanned like an employer would. Here&apos;s how it performed:
        </p>

        <div className="flex flex-col gap-2.5 my-2">
          {suggestions.map((suggestion, index) => (
            <div className="flex flex-row gap-3 items-start" key={index}>
              {suggestion.type === "good" ? (
                <CheckIcon className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <WarningIcon className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              )}
              <p className="text-base text-slate-700">{suggestion.tip}</p>
            </div>
          ))}
        </div>

        <p className="text-sm text-slate-500 pt-2 border-t border-slate-200/60">
          Want a better score? Improve your resume by applying the suggestions listed below.
        </p>
      </div>
    </div>
  );
}
