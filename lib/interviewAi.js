// Server-side AI prompt construction, schemas, and helpers for Mock Interviews

import {
  DEFAULT_FALLBACK_MODEL,
  DEFAULT_FAST_MODEL,
  DEFAULT_HIGH_REASONING_MODEL,
  GEMINI_INTERACTIONS_ENDPOINT as SHARED_INTERACTIONS_ENDPOINT,
} from "./geminiModels.js";

export const DEFAULT_GEMINI_MODEL = DEFAULT_HIGH_REASONING_MODEL;
export const FALLBACK_GEMINI_MODEL = DEFAULT_FALLBACK_MODEL;
export const FAST_GEMINI_MODEL = DEFAULT_FAST_MODEL;
export const GEMINI_INTERACTIONS_ENDPOINT = SHARED_INTERACTIONS_ENDPOINT;

const SILENCE_MARKERS = new Set([
  "[silence / unintelligible response]",
  "[no answer provided]",
  "[no response provided]",
  "[no speech detected]",
  "[silence / no response]",
  "(no response provided)",
  "(no answer provided)",
  "(no speech detected)",
]);

/**
 * Checks whether a candidate answer string contains substantive spoken content.
 */
export function isSubstantiveAnswer(answer) {
  if (typeof answer !== "string") return false;
  const trimmed = answer.trim();
  if (!trimmed) return false;
  if (SILENCE_MARKERS.has(trimmed.toLowerCase())) return false;
  return true;
}

/**
 * Deduplicates and summarizes transcript turns, separating main questions
 * from follow-up turns so follow-ups never inflate main question completion counts.
 */
export function summarizeTranscript(transcript = [], questionCount = 5) {
  const targetQuestionCount = Math.max(1, Number(questionCount) || 5);
  const rawTurns = Array.isArray(transcript) ? transcript : [];

  const dedupedTurns = [];
  const seenKeys = new Set();

  for (const turn of rawTurns) {
    if (!turn || typeof turn !== "object") continue;
    const question = typeof turn.question === "string" ? turn.question.trim() : "";
    const answer = typeof turn.answer === "string" ? turn.answer.trim() : "";
    if (!question && !answer) continue;

    const isFollowUp = Boolean(turn.isFollowUp);
    const questionNumber = Number(turn.questionNumber) || 1;
    const dedupeKey = `${questionNumber}|${isFollowUp ? "f" : "m"}|${question}|${answer}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    dedupedTurns.push({
      ...turn,
      question,
      answer,
      questionNumber,
      isFollowUp,
    });
  }

  const evaluatedTurns = dedupedTurns.filter((t) => isSubstantiveAnswer(t.answer));
  const mainTurnsAnswered = evaluatedTurns.filter((t) => !t.isFollowUp);
  const followUpTurnsAnswered = evaluatedTurns.filter((t) => t.isFollowUp);

  // Count distinct main questions answered; follow-ups never inflate main count.
  const distinctMainNumbers = new Set(
    mainTurnsAnswered.map((t, idx) => t.questionNumber || idx + 1)
  );
  let mainQuestionsAnswered = distinctMainNumbers.size;
  if (mainQuestionsAnswered === 0 && evaluatedTurns.length > 0) {
    mainQuestionsAnswered = 1;
  }

  const evaluatedAnswersCount = evaluatedTurns.length;
  const followUpAnswersCount = followUpTurnsAnswered.length;
  const isPartialInterview = mainQuestionsAnswered < targetQuestionCount;

  return {
    dedupedTurns,
    evaluatedTurns,
    evaluatedAnswersCount,
    mainQuestionsAnswered,
    followUpAnswersCount,
    targetQuestionCount,
    isPartialInterview,
  };
}

export const interviewQuestionSchema = {
  type: "object",
  properties: {
    question: { type: "string" },
    questionNumber: { type: "integer" },
    totalTarget: { type: "integer" },
    type: { type: "string" },
    focusArea: { type: "string" },
  },
  required: ["question", "questionNumber", "totalTarget", "type", "focusArea"],
};

export const interviewTurnSchema = {
  type: "object",
  properties: {
    spokenText: { type: "string" },
    isFollowUp: { type: "boolean" },
    isComplete: { type: "boolean" },
    briefAppreciation: { type: "string" },
    nextQuestionNumber: { type: "integer" },
    questionType: { type: "string" },
    focusArea: { type: "string" },
  },
  required: ["spokenText", "isFollowUp", "isComplete", "nextQuestionNumber"],
};

export const evaluationCategorySchema = {
  type: "object",
  properties: {
    sufficientEvidence: { type: "boolean" },
    score: {
      anyOf: [{ type: "integer" }, { type: "null" }],
    },
    feedback: { type: "string" },
    strengths: { type: "array", items: { type: "string" } },
    improvements: { type: "array", items: { type: "string" } },
  },
  required: [
    "sufficientEvidence",
    "score",
    "feedback",
    "strengths",
    "improvements",
  ],
};

export const EVALUATION_CATEGORY_KEYS = [
  "communicationSkills",
  "technicalKnowledge",
  "problemSolving",
  "roleFit",
  "confidenceClarity",
  "adaptabilityCollaboration",
];

export const interviewEvaluationSchema = {
  type: "object",
  properties: {
    overallScore: { type: "integer" },
    finalAssessment: { type: "string" },
    categories: {
      type: "object",
      properties: {
        communicationSkills: evaluationCategorySchema,
        technicalKnowledge: evaluationCategorySchema,
        problemSolving: evaluationCategorySchema,
        roleFit: evaluationCategorySchema,
        confidenceClarity: evaluationCategorySchema,
        adaptabilityCollaboration: evaluationCategorySchema,
      },
      required: [
        "communicationSkills",
        "technicalKnowledge",
        "problemSolving",
        "roleFit",
        "confidenceClarity",
        "adaptabilityCollaboration",
      ],
    },
    topStrengths: { type: "array", items: { type: "string" } },
    keyAreasToImprove: { type: "array", items: { type: "string" } },
    actionableRecommendations: { type: "array", items: { type: "string" } },
  },
  required: [
    "overallScore",
    "finalAssessment",
    "categories",
    "topStrengths",
    "keyAreasToImprove",
    "actionableRecommendations",
  ],
};

/**
 * Validates and normalizes an evaluation payload from Gemini or mock mode.
 * Calculates overallScore consistently across the 6 evaluation categories
 * (averaging only categories with sufficientEvidence=true and a numeric score).
 * Returns null if the payload is missing required structure so callers never
 * silently substitute fabricated scores on malformed AI responses.
 */
export function normalizeEvaluation(
  raw,
  {
    transcript = [],
    questionCount = 5,
    evaluationSource = "ai",
    sessionId = "",
  } = {}
) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.overallScore !== "number" || Number.isNaN(raw.overallScore)) {
    return null;
  }
  if (!raw.categories || typeof raw.categories !== "object") {
    return null;
  }

  const summary = summarizeTranscript(transcript, questionCount);

  const normalizedCategories = {};
  for (const key of EVALUATION_CATEGORY_KEYS) {
    const cat = raw.categories[key];
    if (!cat || typeof cat !== "object") {
      normalizedCategories[key] = {
        sufficientEvidence: false,
        score: null,
        feedback:
          "Insufficient evidence in the recorded answers to evaluate this category.",
        strengths: [],
        improvements: [],
      };
      continue;
    }

    const hasScore =
      cat.sufficientEvidence !== false &&
      cat.score !== null &&
      typeof cat.score === "number" &&
      !Number.isNaN(cat.score) &&
      cat.score >= 0;

    normalizedCategories[key] = {
      sufficientEvidence: Boolean(hasScore),
      score: hasScore ? Math.max(0, Math.min(100, Math.round(cat.score))) : null,
      feedback:
        typeof cat.feedback === "string" && cat.feedback.trim()
          ? cat.feedback.trim()
          : hasScore
          ? "Evaluated based on recorded transcript."
          : "Insufficient evidence in the recorded answers to evaluate this category.",
      strengths: Array.isArray(cat.strengths)
        ? cat.strengths.filter((s) => typeof s === "string" && s.trim())
        : [],
      improvements: Array.isArray(cat.improvements)
        ? cat.improvements.filter((s) => typeof s === "string" && s.trim())
        : [],
    };
  }

  const evidencedScores = EVALUATION_CATEGORY_KEYS.map(
    (key) => normalizedCategories[key]
  )
    .filter(
      (cat) =>
        cat.sufficientEvidence &&
        typeof cat.score === "number" &&
        !Number.isNaN(cat.score)
    )
    .map((cat) => cat.score);

  const computedOverallScore =
    evidencedScores.length > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              evidencedScores.reduce((sum, s) => sum + s, 0) /
                evidencedScores.length
            )
          )
        )
      : Math.max(0, Math.min(100, Math.round(raw.overallScore)));

  const isMock = evaluationSource === "mock";

  return {
    overallScore: computedOverallScore,
    finalAssessment:
      typeof raw.finalAssessment === "string" ? raw.finalAssessment.trim() : "",
    categories: normalizedCategories,
    topStrengths: Array.isArray(raw.topStrengths)
      ? raw.topStrengths.filter((s) => typeof s === "string" && s.trim())
      : [],
    keyAreasToImprove: Array.isArray(raw.keyAreasToImprove)
      ? raw.keyAreasToImprove.filter((s) => typeof s === "string" && s.trim())
      : [],
    actionableRecommendations: Array.isArray(raw.actionableRecommendations)
      ? raw.actionableRecommendations.filter((s) => typeof s === "string" && s.trim())
      : [],
    evaluationSource: isMock ? "mock" : "ai",
    isMock,
    sourceLabel: isMock
      ? "Demo feedback — not based on your answers"
      : "AI-evaluated",
    isPartialInterview: summary.isPartialInterview,
    mainQuestionsAnswered: summary.mainQuestionsAnswered,
    followUpAnswersCount: summary.followUpAnswersCount,
    evaluatedAnswersCount: summary.evaluatedAnswersCount,
    targetQuestionCount: summary.targetQuestionCount,
    sessionId: sessionId || raw.sessionId || "",
  };
}

/**
 * Builds prompt for the initial or next question
 */
export function buildQuestionPrompt({
  jobTitle,
  companyName,
  jobDescription,
  resumeText,
  experienceLevel,
  difficulty,
  interviewType,
  questionCount,
  history = [],
}) {
  const isOpening = history.length === 0;

  let contextSourceText = "";
  if (resumeText && jobDescription) {
    contextSourceText = `Both resume and job description are provided. Synthesize both, prioritizing role-critical requirements from the job description and validating them against experiences mentioned in the resume.`;
  } else if (resumeText) {
    contextSourceText = `Resume is provided. Ground technical and project questions in the candidate's actual projects, technologies, and academic background. Never invent resume experiences or claim skills not present.`;
  } else if (jobDescription) {
    contextSourceText = `Job description is provided without a resume. Focus questions on key responsibilities, qualifications, and domain skills specified in the job description.`;
  } else {
    contextSourceText = `Neither resume nor job description is provided. Generate core role-specific questions typical for a ${experienceLevel} ${jobTitle}.`;
  }

  const historySummary = history
    .map(
      (turn, idx) =>
        `Q${idx + 1}${turn.isFollowUp ? " (Follow-up)" : ""}: ${turn.question}\nCandidate Answer: ${turn.answer || "[No answer provided]"}`
    )
    .join("\n\n");

  return `You are an expert, professional, and supportive technical interviewer conducting a voice mock interview.

Interview Details:
- Target Job Role: ${jobTitle || "Software Engineer"}
${companyName ? `- Company: ${companyName}\n` : ""}- Experience Level: ${experienceLevel || "Fresher / Entry Level"}
- Difficulty: ${difficulty || "Medium"}
- Interview Format: ${interviewType || "Mixed interview"}
- Target Main Question Count: ${questionCount || 5}
- Context Source Guideline: ${contextSourceText}
${resumeText ? `\nCandidate Resume Excerpt:\n${String(resumeText).slice(0, 4000)}\n` : ""}${jobDescription ? `\nJob Description Excerpt:\n${String(jobDescription).slice(0, 2500)}\n` : ""}
${isOpening ? "This is the very first question of the interview. Start with a warm, natural introduction to the interview and pose a clear, welcoming opening question suitable for the role and experience level." : "Generate the next primary interview question based on the candidate's profile and progress."}

Previous conversation history:
${historySummary || "None (Interview starting)"}

Guidelines:
1. Speak clearly and concisely as if speaking aloud in a real voice call (1-3 sentences maximum).
2. Avoid bullet points, markdown formatting, code blocks, or asterisks in the question text because it will be spoken via Text-To-Speech.
3. Tailor the depth to ${difficulty} level for a ${experienceLevel} candidate.
4. Keep the question focused and direct.

Return structured JSON conforming to the schema.`;
}

/**
 * Builds prompt for conversational turn / follow-up decision
 */
export function buildTurnPrompt({
  jobTitle,
  companyName,
  jobDescription,
  resumeText,
  experienceLevel,
  difficulty,
  interviewType,
  questionCount,
  currentQuestion,
  currentAnswer,
  history = [],
  mainQuestionsAsked = 1,
}) {
  const historySummary = history
    .map(
      (turn, idx) =>
        `Turn ${idx + 1} (${turn.isFollowUp ? `Follow-up on Q${turn.questionNumber || 1}` : `Main Q${turn.questionNumber || idx + 1}`}):\nInterviewer: ${turn.question}\nCandidate: ${turn.answer || "[No answer provided]"}`
    )
    .join("\n\n");

  return `You are an expert interviewer evaluating a candidate's spoken response during an interactive voice interview.

Role: ${jobTitle}
${companyName ? `Company: ${companyName}\n` : ""}Experience Level: ${experienceLevel}
Interview Type: ${interviewType}
Difficulty: ${difficulty}
Main Questions Asked So Far: ${mainQuestionsAsked} of ${questionCount}

Current Question: "${currentQuestion}"
Candidate Answer: "${currentAnswer || ""}"

Conversation History So Far:
${historySummary || "First turn"}

Context Guidelines:
- If the candidate's answer is very brief, unclear, or claims a significant result without details, you may ask ONE natural follow-up question (set isFollowUp=true and keep nextQuestionNumber=${mainQuestionsAsked}).
- Do NOT force a follow-up after every answer. If the candidate answered sufficiently, move to the next main question (set isFollowUp=false and nextQuestionNumber=${mainQuestionsAsked + 1}).
- Follow-up questions do NOT increment the main question number.
- If the answer was genuinely solid, you may include brief, natural appreciation (e.g., "Thanks for that clear explanation.", "Good breakdown.") before the next question, but avoid generic repetitive praise.
- If the candidate stayed silent, murmured, or their answer was unintelligible, respond politely asking them to repeat or clarify.
- If target main question count (${questionCount}) is completed and no critical follow-up is needed, set isComplete=true and conclude warmly.
- Keep the spoken text conversational and natural (1-3 sentences), ready for Text-To-Speech. No bullet points or markdown symbols.

Return structured JSON conforming to the schema.`;
}

/**
 * Builds prompt for comprehensive post-interview evaluation
 */
export function buildEvaluationPrompt({
  jobTitle,
  companyName,
  jobDescription,
  resumeText,
  experienceLevel,
  difficulty,
  interviewType,
  transcript = [],
  questionCount = 5,
}) {
  const summary = summarizeTranscript(transcript, questionCount);
  const {
    evaluatedTurns,
    evaluatedAnswersCount,
    mainQuestionsAnswered,
    followUpAnswersCount,
    targetQuestionCount,
    isPartialInterview,
  } = summary;

  const formattedTranscript = evaluatedTurns
    .map(
      (t, idx) =>
        `Turn ${idx + 1} (${t.isFollowUp ? `Follow-up on Main Question ${t.questionNumber || 1}` : `Main Question ${t.questionNumber || idx + 1}`}):\nInterviewer: ${t.question}\nCandidate: ${t.answer}`
    )
    .join("\n\n");

  const completionHeader = isPartialInterview
    ? `PARTIAL INTERVIEW: The candidate answered ${mainQuestionsAnswered} of ${targetQuestionCount} intended main questions (${evaluatedAnswersCount} total answer turn(s), including ${followUpAnswersCount} follow-up answer(s)) before ending the session early.`
    : `COMPLETE INTERVIEW: The candidate completed ${mainQuestionsAnswered} of ${targetQuestionCount} main questions (${evaluatedAnswersCount} total answer turn(s), including ${followUpAnswersCount} follow-up answer(s)).`;

  return `You are a senior hiring manager and talent evaluator conducting a rigorous, honest, evidence-based evaluation of a candidate's mock interview.

Target Role: ${jobTitle || "Software Engineer"}
${companyName ? `Company: ${companyName}\n` : ""}Experience Level: ${experienceLevel || "Fresher / Entry Level"}
Difficulty: ${difficulty || "Medium"}
Interview Type: ${interviewType || "Mixed interview"}
Intended Main Question Count: ${targetQuestionCount}
Main Questions Answered: ${mainQuestionsAnswered} of ${targetQuestionCount}
Follow-Up Answers Recorded: ${followUpAnswersCount}
Total Recorded Answers Evaluated: ${evaluatedAnswersCount}
Completion Status: ${completionHeader}

Recorded Interview Transcript:
${formattedTranscript}

Strict Evaluation Rules:
1. Evaluate ONLY the evidence actually present in the candidate's recorded answers in the transcript above.
2. Do NOT invent answers, achievements, skills, projects, or evidence that the candidate did not state in the transcript.
3. Distinguish answer quality from interview completion:
   - Do NOT automatically give high scores or low scores just because the interview was short or partial.
   - Do NOT multiply or scale down scores by the fraction of questions answered.
   - Rate the quality, relevance, correctness, reasoning, and communication of the answers that WERE provided.
4. If the interview was partial (${mainQuestionsAnswered} of ${targetQuestionCount} main questions answered), explicitly state in finalAssessment that this is a partial interview evaluation based on ${evaluatedAnswersCount} recorded answer(s) out of ${targetQuestionCount} planned main questions.
5. Language & Accent Fairness:
   - Candidates may speak in English, Marathi, Hindi, or mixed-language speech (e.g., Marathi-English or Hindi-English).
   - Keep all scores strictly evidence-based and do NOT penalize language choice, accent, or grammatical imperfections unrelated to the category being evaluated.
6. Evaluate across the 6 categories ONLY where sufficient evidence exists in the transcript:
   - communicationSkills: Clarity, verbal structure, conciseness, and articulation in the recorded answer(s).
   - technicalKnowledge: Accuracy and depth of technical concepts and domain tools demonstrated in the transcript.
   - problemSolving: Methodical approach to challenges, debugging, reasoning, and trade-offs demonstrated in the transcript.
   - roleFit: Alignment with ${jobTitle || "the target role"} expectations at the ${experienceLevel || "stated"} level based on the answers provided.
   - confidenceClarity: Directness, organization of reasoning, and verbal composure in the transcript (never speculate on body language or facial expressions).
   - adaptabilityCollaboration: Evidence of adapting to different working styles, communicating expectations respectfully, collaborating to improve team performance, and managing deadlines, task evaluation, and testing constructively.
7. CRITICAL — Category Evidence & Overall Score Rule:
   - If a category HAS sufficient evidence in the recorded answer(s) to be reasonably evaluated, set sufficientEvidence=true and provide an honest integer score from 0 to 100.
   - If a category CANNOT reasonably be evaluated from the available answer(s) (for example, in a partial interview where the answered question(s) did not provide evidence of technical knowledge, problem-solving, or adaptability and collaboration), you MUST set sufficientEvidence=false, set score=null, and write "Insufficient evidence: ..." in feedback explaining what could not be assessed from the limited transcript. Never fabricate a numeric score for an unevidenced category.
   - Set overallScore to the rounded average of the categories that have sufficientEvidence=true.
8. Provide concrete references to the candidate's actual answers in topStrengths, keyAreasToImprove, and actionableRecommendations.

Return structured JSON strictly conforming to the schema.`;
}

/**
 * Mock question generator for explicit demo/mock mode (INTERVIEW_MOCK=true)
 */
export function createMockQuestion({
  jobTitle = "Frontend Developer",
  experienceLevel = "Fresher / Entry Level",
  interviewType = "Mixed interview",
  questionCount = 5,
  questionNumber = 1,
}) {
  const mockQuestions = [
    `Welcome! To kick off our ${interviewType} for the ${jobTitle} position, could you walk me through your background and the technical projects you are most proud of?`,
    `Great. In your work with ${jobTitle} responsibilities, how do you approach application architecture and state management?`,
    `Can you describe a challenging bug or technical obstacle you encountered in a recent project, and how you systematically diagnosed and resolved it?`,
    `Tell me about a time when you had to collaborate with teammates or adapt to unexpected changes in project requirements. How did you handle communication?`,
    `As we conclude, how do you stay updated with emerging technologies and best practices as a ${experienceLevel} engineer?`,
  ];

  const index = Math.min(Math.max(0, questionNumber - 1), mockQuestions.length - 1);
  return {
    question: mockQuestions[index],
    questionNumber,
    totalTarget: questionCount,
    type: interviewType,
    focusArea: "Core Concepts & Experience",
  };
}

/**
 * Mock turn evaluator for explicit demo/mock mode (INTERVIEW_MOCK=true)
 */
export function createMockTurn({
  jobTitle = "Frontend Developer",
  experienceLevel = "Fresher / Entry Level",
  interviewType = "Mixed interview",
  mainQuestionsAsked = 1,
  questionCount = 5,
  currentAnswer = "",
  isCurrentFollowUp = false,
}) {
  const words = (currentAnswer || "").trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  // Ask a follow-up if the first main answer was very brief and we haven't already asked a follow-up
  if (!isCurrentFollowUp && wordCount < 10 && mainQuestionsAsked === 1) {
    return {
      spokenText:
        "Could you elaborate a bit more on that? Specifically, what was your personal contribution to that project?",
      isFollowUp: true,
      isComplete: false,
      briefAppreciation: "",
      nextQuestionNumber: mainQuestionsAsked,
      questionType: "Clarification",
      focusArea: "Project Details",
    };
  }

  const isComplete = mainQuestionsAsked >= questionCount;
  if (isComplete) {
    return {
      spokenText:
        "Thank you so much for taking the time to complete this interview. That concludes all our questions for today. I will now prepare your performance evaluation.",
      isFollowUp: false,
      isComplete: true,
      briefAppreciation: "Thank you for sharing your thoughtful insights.",
      nextQuestionNumber: mainQuestionsAsked,
      questionType: "Conclusion",
      focusArea: "Wrap-up",
    };
  }

  const nextQNum = mainQuestionsAsked + 1;
  const nextQ = createMockQuestion({
    jobTitle,
    experienceLevel,
    interviewType,
    questionNumber: nextQNum,
    questionCount,
  });

  return {
    spokenText: `${wordCount > 25 ? "Thanks, that is a clear explanation. " : ""}${nextQ.question}`,
    isFollowUp: false,
    isComplete: false,
    briefAppreciation: wordCount > 25 ? "Good breakdown." : "",
    nextQuestionNumber: nextQNum,
    questionType: nextQ.type,
    focusArea: nextQ.focusArea,
  };
}

/**
 * Mock evaluation generator ONLY for explicit demo/mock mode (INTERVIEW_MOCK=true).
 * Always clearly labeled as Demo feedback and reflects partial vs complete transcripts honestly.
 */
export function createMockEvaluation({
  jobTitle = "Software Engineer",
  experienceLevel = "Fresher / Entry Level",
  transcript = [],
  questionCount = 5,
  sessionId = "",
}) {
  const summary = summarizeTranscript(transcript, questionCount);
  const {
    evaluatedTurns,
    evaluatedAnswersCount,
    mainQuestionsAnswered,
    followUpAnswersCount,
    targetQuestionCount,
    isPartialInterview,
  } = summary;

  // Check if technical, problem-solving, or adaptability/collaboration terms were actually evidenced in partial transcript
  const combinedAnswers = evaluatedTurns.map((t) => t.answer).join(" ");
  const hasProblemSolvingEvidence =
    !isPartialInterview ||
    evaluatedTurns.length >= 2 ||
    /\b(bug|debug|issue|solve|resolved|fixed|challenge|trade-?off|optimize|error|architecture|design|task\s+evaluate|testing)\b|प्रॉब्लेम|तपासणी/i.test(
      combinedAnswers
    );
  const hasTechnicalEvidence =
    !isPartialInterview ||
    /\b(react|node|javascript|typescript|python|java|sql|api|css|html|database|state|component|system|code|test|testing|algorithm|cloud|aws|docker|git|framework)\b/i.test(
      combinedAnswers
    );
  const hasAdaptabilityEvidence =
    !isPartialInterview ||
    evaluatedTurns.length >= 2 ||
    /\b(team|collaborat|working\s+style|expectation|deadline|task\s+evaluate|testing|colleague|teammate|adapt|feedback|together|performance)\b|सोबत\s+काम|वेगळी\s+असते|सुधारण्यासाठी|आम्ही|साथ\s+काम|टीम/i.test(
      combinedAnswers
    );

  const rawMock = {
    overallScore: 78,
    finalAssessment: isPartialInterview
      ? `[DEMO FEEDBACK] Partial interview assessment for ${jobTitle} (${experienceLevel}): Evaluated ${evaluatedAnswersCount} recorded answer(s) across ${mainQuestionsAnswered} of ${targetQuestionCount} intended main questions${followUpAnswersCount > 0 ? ` (including ${followUpAnswersCount} follow-up answer(s))` : ""}. This is simulated demo feedback and is not generated by live AI.`
      : `[DEMO FEEDBACK] Completed interview assessment for ${jobTitle} (${experienceLevel}) across ${mainQuestionsAnswered} of ${targetQuestionCount} main questions (${evaluatedAnswersCount} total answer turns). This is simulated demo feedback and is not generated by live AI.`,
    categories: {
      communicationSkills: {
        sufficientEvidence: true,
        score: 80,
        feedback:
          "Demo evaluation: Clear verbal pacing and understandable sentence structure in the recorded response(s).",
        strengths: ["Clear verbal articulation in recorded turns"],
        improvements: ["Include concise summary statements at the end of answers"],
      },
      technicalKnowledge: hasTechnicalEvidence
        ? {
            sufficientEvidence: true,
            score: 76,
            feedback:
              "Demo evaluation: Referenced relevant technical concepts and tools in the recorded response(s).",
            strengths: ["Mentioned relevant domain technologies"],
            improvements: ["Explain underlying trade-offs and implementation details"],
          }
        : {
            sufficientEvidence: false,
            score: null,
            feedback: `Insufficient evidence: Only ${mainQuestionsAnswered} of ${targetQuestionCount} main questions was answered, without enough technical depth to evaluate domain knowledge.`,
            strengths: [],
            improvements: [
              "Complete technical questions to allow assessment of domain knowledge",
            ],
          },
      problemSolving: hasProblemSolvingEvidence
        ? {
            sufficientEvidence: true,
            score: 75,
            feedback:
              "Demo evaluation: Outlined a logical approach to addressing requirements and technical challenges.",
            strengths: ["Structured approach to describing engineering work"],
            improvements: ["Discuss edge cases and debugging trade-offs explicitly"],
          }
        : {
            sufficientEvidence: false,
            score: null,
            feedback: `Insufficient evidence: The partial interview (${mainQuestionsAnswered} of ${targetQuestionCount} main questions answered) ended before problem-solving scenarios were explored.`,
            strengths: [],
            improvements: [
              "Answer problem-solving and debugging questions to evaluate analytical reasoning",
            ],
          },
      roleFit: {
        sufficientEvidence: true,
        score: 78,
        feedback: `Demo evaluation: Response(s) align with baseline expectations for a ${experienceLevel} ${jobTitle} candidate.`,
        strengths: ["Relevant background alignment with target role"],
        improvements: ["Connect past project outcomes directly to role responsibilities"],
      },
      confidenceClarity: {
        sufficientEvidence: true,
        score: 79,
        feedback:
          "Demo evaluation: Delivered spoken response(s) with directness and organized thoughts.",
        strengths: ["Composed and direct phrasing"],
        improvements: ["Back up key claims with concrete metrics or examples"],
      },
      adaptabilityCollaboration: hasAdaptabilityEvidence
        ? {
            sufficientEvidence: true,
            score: 80,
            feedback:
              "Demo evaluation: Demonstrated willingness to understand different working styles, align on expectations respectfully, collaborate to improve team performance, and handle deadlines, task evaluation, and testing constructively.",
            strengths: [
              "Constructive approach to different working styles, expectations, and team deadlines",
            ],
            improvements: [
              "Share a specific real-world example of resolving a deadline or testing bottleneck with teammates",
            ],
          }
        : {
            sufficientEvidence: false,
            score: null,
            feedback: `Insufficient evidence: The recorded response(s) (${mainQuestionsAnswered} of ${targetQuestionCount} main questions) did not include enough evidence of adapting to working styles, team collaboration, or managing deadlines and testing.`,
            strengths: [],
            improvements: [
              "Provide examples of teamwork, expectation communication, and deadline/testing collaboration",
            ],
          },
    },
    topStrengths: [
      "Communicated ideas clearly in the recorded response(s).",
      `Addressed the question context for the ${jobTitle} role.`,
    ],
    keyAreasToImprove: isPartialInterview
      ? [
          `Complete all ${targetQuestionCount} planned main questions (only ${mainQuestionsAnswered} of ${targetQuestionCount} completed) for a comprehensive evaluation.`,
          "Provide specific project metrics and technical trade-offs in your answers.",
        ]
      : [
          "Quantify results and performance metrics achieved in projects.",
          "Explicitly mention error handling and edge cases when discussing implementations.",
        ],
    actionableRecommendations: [
      "Structure responses using the STAR method (Situation, Task, Action, Result).",
      "Prepare 2-3 specific project examples with measurable outcomes.",
    ],
  };

  return normalizeEvaluation(rawMock, {
    transcript,
    questionCount,
    evaluationSource: "mock",
    sessionId,
  });
}

export const PROBABLE_QUESTIONS_COUNT = 20;

export const probableQuestionsSchema = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          questionNumber: { type: "integer" },
          question: { type: "string" },
          category: { type: "string" },
        },
        required: ["questionNumber", "question", "category"],
      },
    },
  },
  required: ["questions"],
};

/**
 * Resolves the human-readable context source label for probable questions or interview setup.
 */
export function resolveInterviewContextSource({ resumeText = "", jobDescription = "" } = {}) {
  const hasResume = Boolean(typeof resumeText === "string" && resumeText.trim());
  const hasJobDescription = Boolean(
    typeof jobDescription === "string" && jobDescription.trim()
  );
  if (hasResume && hasJobDescription) {
    return "Resume & Job Description";
  }
  if (hasResume) {
    return "Resume & Target Role";
  }
  if (hasJobDescription) {
    return "Job Description & Target Role";
  }
  return "General questions for target role";
}

/**
 * Builds the prompt for generating 20 probable interview questions in one batched call.
 */
export function buildProbableQuestionsPrompt({
  jobTitle = "Software Engineer",
  companyName = "",
  jobDescription = "",
  resumeText = "",
  experienceLevel = "Fresher / Entry Level",
  difficulty = "Medium",
  interviewType = "Mixed interview",
} = {}) {
  const cleanResume = typeof resumeText === "string" ? resumeText.trim() : "";
  const cleanJD = typeof jobDescription === "string" ? jobDescription.trim() : "";

  let contextInstructions = "";
  if (cleanResume && cleanJD) {
    contextInstructions =
      "Both resume and job description are provided. Use both sources to generate questions, prioritizing requirements and responsibilities from the job description while connecting them to relevant projects, skills, and experience in the candidate's resume.";
  } else if (cleanResume) {
    contextInstructions =
      "Resume is provided without a job description. Generate questions grounded in the candidate's actual resume projects, skills, technologies, and experience combined with the selected job role. Never invent resume details not present in the resume.";
  } else if (cleanJD) {
    contextInstructions =
      "Job description is provided without a resume. Generate questions grounded in the responsibilities, technical stack, and qualifications in the job description combined with the selected job role.";
  } else {
    contextInstructions = `Neither resume nor job description is provided. Generate general, high-value interview questions tailored to a ${experienceLevel} ${jobTitle}.`;
  }

  let typeDistribution = "";
  if (interviewType === "Technical") {
    typeDistribution =
      "Focus primarily on technical concepts, coding/architecture fundamentals, debugging, and role-specific engineering skills.";
  } else if (interviewType === "HR / Behavioral") {
    typeDistribution =
      "Focus primarily on behavioral, teamwork, communication, adaptability, conflict resolution, and workplace situational questions.";
  } else if (interviewType === "Project-based") {
    typeDistribution =
      "Focus primarily on project architecture, technical decisions, trade-offs, implementation challenges, testing, and individual contributions.";
  } else {
    typeDistribution =
      "Include a balanced mix of Technical, Project-based, and HR / Behavioral questions.";
  }

  return `You are an expert technical hiring manager preparing a focused preparation list of probable interview questions for a candidate.

Target Configuration:
- Target Job Role: ${jobTitle || "Software Engineer"}
${companyName ? `- Target Company: ${companyName}\n` : ""}- Experience Level: ${experienceLevel || "Fresher / Entry Level"}
- Interview Type: ${interviewType || "Mixed interview"}
- Difficulty: ${difficulty || "Medium"}

Context Rule:
${contextInstructions}

Interview Type Guideline:
${typeDistribution}
${cleanResume ? `\nCandidate Resume Excerpt:\n${cleanResume.slice(0, 4500)}\n` : ""}${cleanJD ? `\nJob Description Excerpt:\n${cleanJD.slice(0, 3000)}\n` : ""}
Strict Output Requirements:
1. Generate EXACTLY ${PROBABLE_QUESTIONS_COUNT} distinct, realistic, and relevant interview questions numbered 1 through ${PROBABLE_QUESTIONS_COUNT}.
2. Each item must include:
   - "questionNumber": integer from 1 to ${PROBABLE_QUESTIONS_COUNT}
   - "question": a clear, direct interview question (no sample answers, hints, or multi-paragraph explanations)
   - "category": concise label such as "Technical", "Project-based", "Problem-Solving", "System Design", or "HR / Behavioral"
3. Do NOT repeat questions or include fewer or more than ${PROBABLE_QUESTIONS_COUNT} questions.

Return structured JSON strictly conforming to the schema.`;
}

/**
 * Helper to strip Markdown code fences and extract valid JSON string.
 */
export function cleanJsonText(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) return "";
  let text = rawText.trim();

  // Strip ```json ... ``` or ``` ... ```
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }

  // Find outermost JSON structure (object or array)
  const firstBrace = text.indexOf("{");
  const firstBracket = text.indexOf("[");

  let start = -1;
  let end = -1;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    start = firstBrace;
    end = text.lastIndexOf("}");
  } else if (firstBracket !== -1) {
    start = firstBracket;
    end = text.lastIndexOf("]");
  }

  if (start !== -1 && end > start) {
    return text.slice(start, end + 1).trim();
  }

  return text.trim();
}

/**
 * Extracts and deduplicates all valid probable question objects from any supported
 * raw payload (parsed object, parsed array, or raw JSON string).
 * Returns an array of valid questions (0 to 20).
 */
export function extractValidProbableQuestions(raw) {
  let parsed = raw;

  if (typeof raw === "string") {
    try {
      const cleaned = cleanJsonText(raw);
      parsed = JSON.parse(cleaned);
    } catch {
      return [];
    }
  }

  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.questions)
    ? parsed.questions
    : Array.isArray(parsed?.probableQuestions)
    ? parsed.probableQuestions
    : Array.isArray(parsed?.interviewQuestions)
    ? parsed.interviewQuestions
    : Array.isArray(parsed?.items)
    ? parsed.items
    : null;

  if (!list || !Array.isArray(list)) {
    return [];
  }

  const cleaned = [];
  const seen = new Set();

  for (const item of list) {
    const text =
      typeof item === "string"
        ? item.trim()
        : typeof item?.question === "string"
        ? item.question.trim()
        : typeof item?.text === "string"
        ? item.text.trim()
        : typeof item?.prompt === "string"
        ? item.prompt.trim()
        : typeof item?.q === "string"
        ? item.q.trim()
        : "";
    if (!text || text.length < 5) continue;

    const normalizedKey = text.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(normalizedKey)) continue;
    seen.add(normalizedKey);

    const category =
      typeof item?.category === "string" && item.category.trim()
        ? item.category.trim()
        : "General";

    cleaned.push({
      questionNumber: cleaned.length + 1,
      question: text,
      category,
    });

    if (cleaned.length === PROBABLE_QUESTIONS_COUNT) {
      break;
    }
  }

  return cleaned;
}

/**
 * Validates and normalizes the probable questions payload to guarantee
 * exactly 20 usable questions before returning to the client or saving to history.
 * Returns null if fewer than 20 valid non-empty questions are present.
 */
export function normalizeProbableQuestions(raw) {
  const cleaned = extractValidProbableQuestions(raw);
  if (cleaned.length !== PROBABLE_QUESTIONS_COUNT) {
    return null;
  }
  return cleaned;
}

/**
 * Builds a targeted prompt to request the remaining missing questions needed to reach exactly 20.
 */
export function buildProbableQuestionsRepairPrompt({
  jobTitle = "Software Engineer",
  companyName = "",
  experienceLevel = "Fresher / Entry Level",
  difficulty = "Medium",
  interviewType = "Mixed interview",
  existingQuestions = [],
  neededCount = 1,
} = {}) {
  const existingListFormatted = existingQuestions
    .map((q, idx) => `${idx + 1}. ${typeof q === "string" ? q : q.question}`)
    .join("\n");

  return `You are an expert technical hiring manager finalizing a 20-question interview question bank for a candidate.

Target Role: ${jobTitle || "Software Engineer"}
${companyName ? `Company: ${companyName}\n` : ""}Experience Level: ${experienceLevel || "Fresher / Entry Level"}
Interview Type: ${interviewType || "Mixed interview"}
Difficulty: ${difficulty || "Medium"}

The first ${existingQuestions.length} questions have already been prepared:
${existingListFormatted}

Generate EXACTLY ${neededCount} NEW, distinct, non-repeating probable interview questions to complete the 20-question set.
Do NOT repeat or closely paraphrase any of the existing questions above.
Each item must include "questionNumber", "question", and "category".

Return structured JSON conforming to the schema with the ${neededCount} new questions.`;
}

/**
 * Generates 20 deterministic mock probable interview questions ONLY when INTERVIEW_MOCK=true.
 */
export function createMockProbableQuestions({
  jobTitle = "Software Engineer",
  companyName = "",
  experienceLevel = "Fresher / Entry Level",
  difficulty = "Medium",
  interviewType = "Mixed interview",
  resumeText = "",
  jobDescription = "",
} = {}) {
  const role = jobTitle || "Software Engineer";
  const companySuffix = companyName ? ` at ${companyName}` : "";
  const hasResume = Boolean(typeof resumeText === "string" && resumeText.trim());
  const hasJD = Boolean(typeof jobDescription === "string" && jobDescription.trim());

  const defaultCategory =
    interviewType === "Technical"
      ? "Technical"
      : interviewType === "HR / Behavioral"
      ? "HR / Behavioral"
      : interviewType === "Project-based"
      ? "Project-based"
      : null;

  const baseTemplates = [
    {
      category: "Introduction",
      question: `Could you walk me through your background and what motivates you to pursue this ${role} role${companySuffix}?`,
    },
    {
      category: "Technical",
      question: `What are the core technical fundamentals every ${experienceLevel} ${role} should master, and how have you applied them?`,
    },
    {
      category: "Project-based",
      question: hasResume
        ? `Looking at the projects on your resume, which project best demonstrates your readiness for a ${role} position and why?`
        : `Can you describe the architecture and technical stack of the most complex project you have built as a ${role}?`,
    },
    {
      category: "Technical",
      question: hasJD
        ? `Based on the job description requirements for ${role}, how does your hands-on experience align with the primary tools and workflows mentioned?`
        : `How do you structure and organize code in a ${role} project to keep it maintainable as new features are added?`,
    },
    {
      category: "Problem-Solving",
      question: `Describe a difficult bug or unexpected failure you encountered in a project. How did you isolate the root cause and fix it?`,
    },
    {
      category: "Technical",
      question: `What performance bottlenecks are most common in ${role} applications, and what techniques do you use to measure and optimize them?`,
    },
    {
      category: "Project-based",
      question: `What was the most important technical trade-off you made in a recent project, and what alternatives did you consider?`,
    },
    {
      category: "Technical",
      question: `How do you approach input validation, error handling, and security best practices in your day-to-day ${role} work?`,
    },
    {
      category: "Technical",
      question: `How do you design and test APIs or data flows so that components remain decoupled and reliable under edge cases?`,
    },
    {
      category: "Problem-Solving",
      question: `If a feature works on your local environment but fails in staging or production, what step-by-step debugging process do you follow?`,
    },
    {
      category: "Project-based",
      question: `How do you write and organize automated tests (unit, integration, or end-to-end) to verify your work before deployment?`,
    },
    {
      category: "Technical",
      question: `At a ${difficulty} difficulty level, how would you explain state management, caching, or data consistency to a fellow ${role}?`,
    },
    {
      category: "HR / Behavioral",
      question: `Tell me about a time you had to collaborate with teammates who had a different working style. How did you align on expectations?`,
    },
    {
      category: "HR / Behavioral",
      question: `Describe a situation where project requirements changed close to a deadline. How did you reprioritize and deliver?`,
    },
    {
      category: "Project-based",
      question: `If you had two extra weeks to improve your most recent project, what architectural or quality improvements would you prioritize?`,
    },
    {
      category: "Technical",
      question: `How do you use version control, code reviews, and CI/CD workflows to maintain high code quality across a team?`,
    },
    {
      category: "Problem-Solving",
      question: `When given an ambiguous technical requirement for a ${role} feature, what questions do you ask before writing any code?`,
    },
    {
      category: "HR / Behavioral",
      question: `Tell me about a piece of constructive technical feedback you received during a review or project, and how you applied it.`,
    },
    {
      category: "Technical",
      question: `How do you ensure accessibility, usability, or reliability standards are met when delivering features for end users?`,
    },
    {
      category: "HR / Behavioral",
      question: `How do you stay current with evolving tools and engineering practices relevant to a ${experienceLevel} ${role}${companySuffix}?`,
    },
  ];

  return baseTemplates.map((item, idx) => ({
    questionNumber: idx + 1,
    question: item.question,
    category: defaultCategory || item.category,
  }));
}
