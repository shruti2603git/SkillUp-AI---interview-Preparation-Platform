"use client";

import { useState } from "react";
import Link from "next/link";
import { clearActiveInterviewSessionPointer } from "@/lib/interviewSession";

const CATEGORY_META = {
  communicationSkills: {
    label: "Communication Skills",
    description: "Clarity, verbal structure, conciseness, and articulation.",
  },
  technicalKnowledge: {
    label: "Technical Knowledge",
    description: "Depth of domain knowledge, accuracy of terminology, and tools.",
  },
  problemSolving: {
    label: "Problem-Solving",
    description: "Methodological approach to challenges, debugging, and trade-offs.",
  },
  roleFit: {
    label: "Role Fit",
    description: "Alignment with target role expectations and level.",
  },
  confidenceClarity: {
    label: "Confidence & Clarity",
    description: "Composure, organized reasoning, and directness of answers.",
  },
  adaptabilityCollaboration: {
    label: "Adaptability and Collaboration",
    description:
      "Adapting to different working styles, communicating expectations respectfully, collaborating to improve team performance, and managing deadlines, task evaluation, and testing constructively.",
  },
};

function getScoreBadgeColor(score) {
  if (score >= 85) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (score >= 70) return "bg-indigo-50 text-indigo-700 border-indigo-200";
  if (score >= 55) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
}

export default function InterviewResultsView({
  evaluation,
  transcript = [],
  sessionConfig = {},
  initialTab = "overview",
}) {
  const [activeTab, setActiveTab] = useState(() =>
    initialTab === "transcript" || !evaluation ? "transcript" : "overview"
  );

  const categories = evaluation?.categories ?? {};
  const evidencedCategoryScores = Object.keys(CATEGORY_META)
    .map((key) => categories[key])
    .filter(
      (cat) =>
        cat &&
        cat.sufficientEvidence !== false &&
        typeof cat.score === "number" &&
        !Number.isNaN(cat.score)
    )
    .map((cat) => cat.score);

  const overallScore =
    typeof evaluation?.overallScore === "number" && !Number.isNaN(evaluation.overallScore)
      ? evaluation.overallScore
      : evidencedCategoryScores.length > 0
      ? Math.round(
          evidencedCategoryScores.reduce((sum, s) => sum + s, 0) /
            evidencedCategoryScores.length
        )
      : null;
  const topStrengths = evaluation?.topStrengths ?? [];
  const keyAreasToImprove = evaluation?.keyAreasToImprove ?? [];
  const recommendations = evaluation?.actionableRecommendations ?? [];
  const finalAssessment = evaluation?.finalAssessment ?? "";

  const isMock =
    evaluation?.isMock === true || evaluation?.evaluationSource === "mock";
  const sourceLabel = !evaluation
    ? "Transcript Saved"
    : isMock
    ? "Demo feedback — not based on your answers"
    : "AI-evaluated";

  const targetQuestionCount =
    Number(evaluation?.targetQuestionCount) ||
    Number(sessionConfig?.questionCount) ||
    5;
  const nonFollowUpTurns = transcript.filter((t) => !t?.isFollowUp).length;
  const mainQuestionsAnswered =
    typeof evaluation?.mainQuestionsAnswered === "number"
      ? evaluation.mainQuestionsAnswered
      : nonFollowUpTurns || (transcript.length > 0 ? 1 : 0);
  const evaluatedAnswersCount =
    typeof evaluation?.evaluatedAnswersCount === "number"
      ? evaluation.evaluatedAnswersCount
      : transcript.length;
  const followUpAnswersCount =
    typeof evaluation?.followUpAnswersCount === "number"
      ? evaluation.followUpAnswersCount
      : Math.max(0, evaluatedAnswersCount - mainQuestionsAnswered);
  const isPartialInterview =
    typeof evaluation?.isPartialInterview === "boolean"
      ? evaluation.isPartialInterview
      : mainQuestionsAnswered < targetQuestionCount;

  return (
    <div className="space-y-6">
      {/* Demo / Mock Warning Banner when in mock mode */}
      {isMock && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 shadow-2xs flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 font-semibold">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-amber-900 font-bold">
              !
            </span>
            <span>Demo feedback — not based on your answers</span>
          </div>
          <span className="text-amber-800">
            Mock mode is enabled on the server. Scores shown below are simulated for UI demonstration.
          </span>
        </div>
      )}

      {/* Header Banner */}
      <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-900 via-indigo-850 to-slate-900 p-6 sm:p-8 text-white shadow-md">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2.5 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-200 ring-1 ring-indigo-400/30">
                Interview Evaluation Report
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
                  isMock
                    ? "bg-amber-400/20 text-amber-200 ring-amber-300/40"
                    : "bg-emerald-400/20 text-emerald-200 ring-emerald-300/40"
                }`}
              >
                {sourceLabel}
              </span>
              {isPartialInterview && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/25 px-3 py-1 text-xs font-semibold text-amber-100 ring-1 ring-amber-300/40">
                  Partial Interview ({mainQuestionsAnswered} of {targetQuestionCount} main questions)
                </span>
              )}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {sessionConfig?.jobTitle || "Software Engineer"} Mock Interview
            </h1>
            <p className="text-sm text-indigo-100/90 leading-relaxed">
              {finalAssessment ||
                (evaluation
                  ? "Here is your interview assessment based on the answers recorded during this session."
                  : "This mock interview was saved with your recorded answers. No evaluation score was requested.")}
            </p>
            <div className="flex flex-wrap gap-2 pt-1 text-xs text-indigo-200/80">
              <span className="rounded-md bg-white/10 px-2 py-0.5">
                {sessionConfig?.interviewType || "Mixed interview"}
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5">
                {sessionConfig?.experienceLevel || "Fresher"}
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5">
                {sessionConfig?.difficulty || "Medium"} Difficulty
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5">
                {evaluatedAnswersCount}{" "}
                {evaluatedAnswersCount === 1 ? "Answer" : "Answers"} Evaluated (
                {mainQuestionsAnswered}/{targetQuestionCount} Main Questions
                {followUpAnswersCount > 0
                  ? ` + ${followUpAnswersCount} Follow-up${followUpAnswersCount === 1 ? "" : "s"}`
                  : ""}
                )
              </span>
            </div>
          </div>

          {/* Overall Score Circle */}
          <div className="flex flex-col items-center justify-center shrink-0 rounded-2xl bg-white/10 p-5 ring-1 ring-white/15 backdrop-blur-xs min-w-36 text-center">
            <span className="text-xs uppercase font-medium tracking-wider text-indigo-200">
              Overall Score
            </span>
            {overallScore !== null ? (
              <>
                <div className="my-1 text-5xl font-extrabold tracking-tight text-white">
                  {overallScore}
                  <span className="text-xl font-normal text-indigo-200">/100</span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    overallScore >= 75
                      ? "bg-emerald-400/20 text-emerald-200 border-emerald-400/40"
                      : overallScore >= 60
                      ? "bg-amber-400/20 text-amber-200 border-amber-400/40"
                      : "bg-rose-400/20 text-rose-200 border-rose-400/40"
                  }`}
                >
                  {overallScore >= 85
                    ? "Exceptional"
                    : overallScore >= 75
                    ? "Ready for Interviews"
                    : overallScore >= 60
                    ? "Moderate Fit"
                    : "Needs Practice"}
                </span>
              </>
            ) : (
              <div className="my-2 text-sm font-semibold text-indigo-100">
                Insufficient evidence
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Partial Interview Notice */}
      {isPartialInterview && (
        <div
          role="note"
          className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <strong>Partial Interview Evaluation:</strong> Based on{" "}
            <strong>
              {evaluatedAnswersCount}{" "}
              {evaluatedAnswersCount === 1 ? "recorded answer" : "recorded answers"}
            </strong>{" "}
            ({mainQuestionsAnswered} of {targetQuestionCount} planned main questions).
            Categories without enough evidence are marked{" "}
            <em>Insufficient evidence</em>.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-4 rounded-xl shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab("overview")}
          className={`border-b-2 py-3 px-4 text-xs font-semibold transition ${
            activeTab === "overview"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Performance Breakdown
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("transcript")}
          className={`border-b-2 py-3 px-4 text-xs font-semibold transition ${
            activeTab === "transcript"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Transcript Review ({transcript.length} turns)
        </button>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {!evaluation && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center space-y-2 shadow-xs">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-sm font-bold text-slate-900">No Evaluation Score Generated</h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                This mock interview was saved with its complete spoken transcript. No evaluation was requested before ending.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("transcript")}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-2xs"
              >
                Review Spoken Transcript ({transcript.length} turns)
              </button>
            </div>
          )}

          {/* 6 Evaluation Categories */}
          <div>
            <h2 className="text-base font-bold text-slate-900 mb-3">
              Competency Evaluation (6 Core Categories)
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(CATEGORY_META).map(([key, meta]) => {
                const cat = categories[key];
                const isLegacyOmittedCategory =
                  cat === undefined &&
                  key === "adaptabilityCollaboration" &&
                  Object.keys(categories).length > 0;
                const hasScore =
                  cat &&
                  cat.sufficientEvidence !== false &&
                  cat.score !== null &&
                  typeof cat.score === "number" &&
                  !Number.isNaN(cat.score);

                const feedbackText =
                  cat?.feedback ||
                  (isLegacyOmittedCategory
                    ? "Not evaluated in this earlier 5-category report."
                    : "Insufficient evidence in the recorded answers to evaluate this category.");

                return (
                  <div
                    key={key}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {meta.label}
                        </h3>
                        {hasScore ? (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${getScoreBadgeColor(
                              cat.score
                            )}`}
                          >
                            {cat.score}/100
                          </span>
                        ) : (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                            Insufficient evidence
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mb-3">
                        {meta.description}
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed mb-3">
                        {feedbackText}
                      </p>
                    </div>

                    {(cat?.strengths?.length > 0 || cat?.improvements?.length > 0) && (
                      <div className="pt-3 border-t border-slate-100 text-[11px] space-y-2">
                        {cat.strengths?.[0] && (
                          <div className="flex items-start gap-1.5 text-emerald-700">
                            <span className="font-bold shrink-0">+</span>
                            <span>{cat.strengths[0]}</span>
                          </div>
                        )}
                        {cat.improvements?.[0] && (
                          <div className="flex items-start gap-1.5 text-amber-700">
                            <span className="font-bold shrink-0">&bull;</span>
                            <span>{cat.improvements[0]}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Strengths & Improvements Columns */}
          <div className="grid gap-6 md:grid-cols-2">
            {/* Top Strengths */}
            <div className="rounded-xl border border-emerald-200 bg-gradient-to-b from-emerald-50/40 to-white p-5 shadow-xs">
              <div className="flex items-center gap-2 mb-3">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white text-xs font-bold">
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
                <h3 className="text-sm font-bold text-slate-900">Key Strengths Demonstrated</h3>
              </div>
              {topStrengths.length > 0 ? (
                <ul className="space-y-2.5 text-xs text-slate-700">
                  {topStrengths.map((str, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span
                        className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"
                        aria-hidden="true"
                      >
                        <svg
                          className="h-3 w-3"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      </span>
                      <span>{str}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  Insufficient evidence recorded to list specific strengths.
                </p>
              )}
            </div>

            {/* Areas to Improve */}
            <div className="rounded-xl border border-amber-200 bg-gradient-to-b from-amber-50/40 to-white p-5 shadow-xs">
              <div className="flex items-center gap-2 mb-3">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-600 text-white text-xs font-bold">
                  !
                </div>
                <h3 className="text-sm font-bold text-slate-900">Targeted Areas for Improvement</h3>
              </div>
              {keyAreasToImprove.length > 0 ? (
                <ul className="space-y-2.5 text-xs text-slate-700">
                  {keyAreasToImprove.map((imp, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-amber-600 font-bold shrink-0">&bull;</span>
                      <span>{imp}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  Complete additional interview questions to identify targeted improvement areas.
                </p>
              )}
            </div>
          </div>

          {/* Actionable Recommendations */}
          {recommendations.length > 0 && (
            <div className="rounded-xl border border-indigo-200 bg-gradient-to-b from-indigo-50/30 to-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-2">
                Actionable Next Steps for Real Interviews
              </h3>
              <ul className="space-y-2 text-xs text-slate-700">
                {recommendations.map((rec, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-bold text-indigo-600 shrink-0">{idx + 1}.</span>
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TRANSCRIPT REVIEW */}
      {activeTab === "transcript" && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">Spoken Interview Transcript</h3>
            <span className="text-xs text-slate-500">{transcript.length} turns recorded</span>
          </div>

          {transcript.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No conversational turns were recorded during this session.
            </p>
          ) : (
            <div className="space-y-4">
              {transcript.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-100 bg-slate-50/50 p-4 space-y-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      {item.isFollowUp
                        ? `Interviewer (Follow-up on Q${item.questionNumber || 1})`
                        : `Interviewer (Q${item.questionNumber || idx + 1})`}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900">{item.question}</p>

                  <div className="mt-2 pt-2 border-t border-slate-200/60">
                    <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Your Spoken Answer
                    </span>
                    <p className="mt-1 text-slate-700 leading-relaxed">
                      {item.answer ? (
                        `"${item.answer}"`
                      ) : (
                        <span className="italic text-slate-400">[No speech detected]</span>
                      )}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Link
          href="/interview-practice"
          onClick={() => clearActiveInterviewSessionPointer()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
        >
          &larr; Configure New Interview
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
