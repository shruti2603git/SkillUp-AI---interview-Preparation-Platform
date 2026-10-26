import ScoreGauge from "./ScoreGauge";
import ScoreBadge from "./ScoreBadge";

function CategoryRow({ title, score }) {
  const textColor =
    score > 70
      ? "text-emerald-600"
      : score > 49
        ? "text-amber-600"
        : "text-rose-600";

  return (
    <div className="flex flex-row items-center justify-between bg-slate-50 rounded-2xl p-4 w-full">
      <div className="flex flex-row gap-3 items-center">
        <p className="text-base font-medium text-slate-800">{title}</p>
        <ScoreBadge score={score} />
      </div>
      <p className="text-base font-semibold text-slate-600">
        <span className={textColor}>{score}</span>/100
      </p>
    </div>
  );
}

export default function Summary({ feedback }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm w-full p-6 flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row items-center p-2 gap-6 pb-4 border-b border-slate-100">
        <ScoreGauge score={feedback.overallScore} />

        <div className="flex flex-col gap-1 text-center sm:text-left">
          <h3 className="text-2xl font-bold text-slate-900">Resume Score</h3>
          <p className="text-sm text-slate-500">
            The score is calculated based on the variables listed below.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <CategoryRow title="Tone & Style" score={feedback.toneAndStyle.score} />
        <CategoryRow title="Content" score={feedback.content.score} />
        <CategoryRow title="Structure" score={feedback.structure.score} />
        <CategoryRow title="Skills" score={feedback.skills.score} />
      </div>
    </div>
  );
}
