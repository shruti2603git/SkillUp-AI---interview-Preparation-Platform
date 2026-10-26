import { CheckIcon, WarningIcon } from "./Icons";
import {
  Accordion,
  AccordionContent,
  AccordionHeader,
  AccordionItem,
} from "./Accordion";

function CategoryScoreBadge({ score }) {
  const isGood = score > 69;
  const isMedium = score > 39;
  const badgeClass = isGood
    ? "bg-emerald-100 text-emerald-800"
    : isMedium
      ? "bg-amber-100 text-amber-800"
      : "bg-rose-100 text-rose-800";

  return (
    <div className={`flex flex-row gap-1.5 items-center px-2.5 py-1 rounded-full ${badgeClass}`}>
      {isGood ? (
        <CheckIcon className="w-4 h-4 text-emerald-700" />
      ) : (
        <WarningIcon className="w-4 h-4 text-amber-600" />
      )}
      <p className="text-sm font-semibold">{score}/100</p>
    </div>
  );
}

function CategoryHeader({ title, categoryScore }) {
  return (
    <div className="flex flex-row gap-4 items-center py-2">
      <p className="text-base font-semibold text-slate-900">{title}</p>
      <CategoryScoreBadge score={categoryScore} />
    </div>
  );
}

function CategoryContent({ tips = [] }) {
  return (
    <div className="flex flex-col gap-4 items-center w-full">
      <div className="bg-slate-50 w-full rounded-xl px-4 py-3 grid grid-cols-1 md:grid-cols-2 gap-3">
        {tips.map((tip, index) => (
          <div className="flex flex-row gap-2.5 items-center" key={index}>
            {tip.type === "good" ? (
              <CheckIcon className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <WarningIcon className="w-5 h-5 text-amber-500 shrink-0" />
            )}
            <p className="text-sm font-medium text-slate-700">{tip.tip}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 w-full">
        {tips.map((tip, index) => {
          const isGood = tip.type === "good";
          return (
            <div
              key={`${index}-${tip.tip}`}
              className={`flex flex-col gap-2 rounded-2xl p-4 border ${
                isGood
                  ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                  : "bg-amber-50/70 border-amber-200 text-amber-900"
              }`}
            >
              <div className="flex flex-row gap-2.5 items-center">
                {isGood ? (
                  <CheckIcon className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : (
                  <WarningIcon className="w-5 h-5 text-amber-500 shrink-0" />
                )}
                <p className="text-lg font-bold">{tip.tip}</p>
              </div>
              {tip.explanation && (
                <p className="text-sm text-slate-700 leading-relaxed pl-7">
                  {tip.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Details({ feedback }) {
  return (
    <div className="flex flex-col gap-4 w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
      <Accordion defaultOpen="tone-style">
        <AccordionItem id="tone-style">
          <AccordionHeader itemId="tone-style">
            <CategoryHeader
              title="Tone & Style"
              categoryScore={feedback.toneAndStyle.score}
            />
          </AccordionHeader>
          <AccordionContent itemId="tone-style">
            <CategoryContent tips={feedback.toneAndStyle.tips} />
          </AccordionContent>
        </AccordionItem>

        <AccordionItem id="content">
          <AccordionHeader itemId="content">
            <CategoryHeader
              title="Content"
              categoryScore={feedback.content.score}
            />
          </AccordionHeader>
          <AccordionContent itemId="content">
            <CategoryContent tips={feedback.content.tips} />
          </AccordionContent>
        </AccordionItem>

        <AccordionItem id="structure">
          <AccordionHeader itemId="structure">
            <CategoryHeader
              title="Structure"
              categoryScore={feedback.structure.score}
            />
          </AccordionHeader>
          <AccordionContent itemId="structure">
            <CategoryContent tips={feedback.structure.tips} />
          </AccordionContent>
        </AccordionItem>

        <AccordionItem id="skills">
          <AccordionHeader itemId="skills">
            <CategoryHeader
              title="Skills"
              categoryScore={feedback.skills.score}
            />
          </AccordionHeader>
          <AccordionContent itemId="skills">
            <CategoryContent tips={feedback.skills.tips} />
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}
