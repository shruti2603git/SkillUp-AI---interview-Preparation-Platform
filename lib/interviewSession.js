// Client-side session and storage management for Interview Sessions

const SESSION_PREFIX = "skillup_interview_session_";
const ACTIVE_SESSION_KEY = "skillup_active_interview_session_id";
const HISTORY_KEY = "skillup_interview_history";

let sessionSeq = 0;

function hasStorage() {
  try {
    return typeof sessionStorage !== "undefined";
  } catch {
    return false;
  }
}

/**
 * Creates a unique session identifier.
 * Uses timestamp, monotonic sequence counter, and random suffix to guarantee uniqueness
 * even when called multiple times within the same millisecond.
 */
export function createInterviewSessionId() {
  sessionSeq += 1;
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `session_${timestamp}_${sessionSeq}_${random}`;
}

/**
 * Creates a unique identifier for a saved 20 Probable Interview Questions set.
 */
export function createProbableQuestionsId() {
  sessionSeq += 1;
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `probq_${timestamp}_${sessionSeq}_${random}`;
}

/**
 * Sanitizes setup config before storing in history so raw resumeText is never duplicated.
 */
function sanitizeHistoryConfig(config = {}) {
  const safe = { ...config };
  delete safe.resumeText;
  return safe;
}

/**
 * Stores or updates a completed session entry in interview history without
 * overwriting other sessions.
 */
export function saveInterviewToHistory(sessionData) {
  if (!sessionData || !sessionData.id) return;
  if (!hasStorage()) return;

  try {
    const raw = sessionStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];

    const summaryEntry = {
      id: sessionData.id,
      kind: "mock_interview",
      config: sanitizeHistoryConfig(sessionData.config || {}),
      transcript: Array.isArray(sessionData.transcript) ? sessionData.transcript : [],
      evaluation: sessionData.evaluation || null,
      status: sessionData.status || "completed",
      startedAt: sessionData.startedAt || null,
      completedAt: sessionData.completedAt || new Date().toISOString(),
      updatedAt: sessionData.updatedAt || new Date().toISOString(),
    };

    const existingIdx = safeList.findIndex((item) => item && item.id === sessionData.id);
    if (existingIdx >= 0) {
      safeList[existingIdx] = summaryEntry;
    } else {
      safeList.unshift(summaryEntry);
    }

    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(safeList));
  } catch (err) {
    console.warn("Failed to save interview to history:", err);
  }
}

/**
 * Saves a validated 20 Probable Interview Questions list to history as a separate entry.
 * Never overwrites earlier generated question lists or mock interview reports.
 */
export function saveProbableQuestionsToHistory({
  id = "",
  config = {},
  questions = [],
  createdAt = "",
} = {}) {
  if (!Array.isArray(questions) || questions.length !== 20) {
    return null;
  }
  const allValid = questions.every(
    (q) => q && typeof q.question === "string" && q.question.trim().length > 0
  );
  if (!allValid) {
    return null;
  }

  const entryId =
    typeof id === "string" && id.trim() ? id.trim() : createProbableQuestionsId();
  const timestamp = createdAt || new Date().toISOString();

  const sanitizedConfig = {
    jobTitle: config.jobTitle || "Software Engineer",
    companyName: config.companyName || "",
    experienceLevel: config.experienceLevel || "Fresher / Entry Level",
    difficulty: config.difficulty || "Medium",
    interviewType: config.interviewType || "Mixed interview",
    hasResume: Boolean(config.hasResume),
    fileName: config.fileName || "",
    hasJobDescription: Boolean(
      config.hasJobDescription ||
        (typeof config.jobDescription === "string" && config.jobDescription.trim())
    ),
    contextSource: config.contextSource || "General questions for target role",
  };

  const entry = {
    id: entryId,
    kind: "probable_questions",
    config: sanitizedConfig,
    questions: questions.map((q, idx) => ({
      questionNumber: Number(q.questionNumber) || idx + 1,
      question: q.question.trim(),
      category:
        typeof q.category === "string" && q.category.trim()
          ? q.category.trim()
          : "General",
    })),
    questionCount: 20,
    status: "completed",
    createdAt: timestamp,
    completedAt: timestamp,
    updatedAt: timestamp,
  };

  if (!hasStorage()) return entry;

  try {
    const raw = sessionStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];

    // Always insert as a distinct entry unless the exact same entryId already exists
    const existingIdx = safeList.findIndex((item) => item && item.id === entryId);
    if (existingIdx >= 0) {
      safeList[existingIdx] = entry;
    } else {
      safeList.unshift(entry);
    }

    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(safeList));
    return entry;
  } catch (err) {
    console.warn("Failed to save probable questions to history:", err);
    return entry;
  }
}

/**
 * Determines whether a history item is a saved mock interview.
 * Explicitly excludes 20 Probable Question sets, and safely handles older records.
 */
export function isSavedInterview(item) {
  if (!item || typeof item !== "object") return false;
  if (item.kind === "probable_questions" || Array.isArray(item.questions)) {
    return false;
  }
  return Boolean(item.id);
}

/**
 * Determines whether a history item is a saved 20 Probable Interview Questions list.
 */
export function isSavedQuestionList(item) {
  if (!item || typeof item !== "object") return false;
  return item.kind === "probable_questions" || Array.isArray(item.questions);
}

/**
 * Retrieves only saved mock interview sessions from history (newest first).
 */
export function getSavedInterviews() {
  const history = getInterviewHistory();
  return history.filter(isSavedInterview);
}

/**
 * Retrieves only saved 20 Probable Interview Questions lists from history (newest first).
 */
export function getSavedQuestionLists() {
  const history = getInterviewHistory();
  return history.filter(isSavedQuestionList);
}

/**
 * Retrieves a saved 20 Probable Interview Questions entry from history by ID
 * without making any API request.
 */
export function getProbableQuestionsById(id) {
  if (!id || typeof id !== "string" || !id.trim()) return null;
  const cleanId = id.trim();
  const lists = getSavedQuestionLists();
  const match = lists.find((item) => item && item.id === cleanId);
  return match || null;
}

/**
 * Retrieves all completed interview sessions from history (newest first).
 */
export function getInterviewHistory() {
  if (!hasStorage()) return [];

  try {
    const raw = sessionStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn("Failed to retrieve interview history:", err);
    return [];
  }
}

/**
 * Stores session data under its unique sessionId.
 */
export function saveInterviewSession(sessionId, sessionData) {
  if (!sessionId || typeof sessionId !== "string" || !sessionData) return;
  if (!hasStorage()) return;

  try {
    const normalized = {
      ...sessionData,
      id: sessionId,
    };
    sessionStorage.setItem(
      `${SESSION_PREFIX}${sessionId}`,
      JSON.stringify(normalized)
    );
    sessionStorage.setItem(ACTIVE_SESSION_KEY, sessionId);

    if (normalized.status === "completed" && normalized.evaluation) {
      saveInterviewToHistory(normalized);
    }
  } catch (err) {
    console.warn("Failed to save interview session to sessionStorage:", err);
  }
}

/**
 * Retrieves interview session strictly by explicit sessionId.
 * Never falls back to a previous active session ID when sessionId is missing or invalid.
 */
export function getInterviewSession(sessionId) {
  if (!hasStorage()) return null;
  if (!sessionId || typeof sessionId !== "string" || !sessionId.trim()) {
    return null;
  }

  try {
    const cleanId = sessionId.trim();
    const raw = sessionStorage.getItem(`${SESSION_PREFIX}${cleanId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && (!parsed.id || parsed.id === cleanId)) {
        return {
          ...parsed,
          id: cleanId,
        };
      }
    }

    // Fallback: check saved interviews in history
    const savedInterviews = getSavedInterviews();
    const match = savedInterviews.find((item) => item && item.id === cleanId);
    if (match) {
      return {
        ...match,
        id: cleanId,
      };
    }

    return null;
  } catch (err) {
    console.warn("Failed to retrieve interview session:", err);
    return null;
  }
}

/**
 * Updates specific fields in an existing interview session by explicit sessionId.
 */
export function updateInterviewSession(sessionId, patch) {
  if (!sessionId || typeof sessionId !== "string" || !sessionId.trim()) {
    return null;
  }
  const existing = getInterviewSession(sessionId);
  if (!existing) return null;

  const updated = {
    ...existing,
    ...patch,
    id: sessionId.trim(),
    updatedAt: new Date().toISOString(),
  };
  saveInterviewSession(sessionId.trim(), updated);
  return updated;
}

/**
 * Clears only the active session ID pointer while preserving all saved sessions
 * and interview history in sessionStorage.
 */
export function clearActiveInterviewSessionPointer() {
  if (!hasStorage()) return;
  try {
    sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // ignore
  }
}

/**
 * Removes a specific session from storage without clearing other sessions or history.
 */
export function clearInterviewSession(sessionId) {
  if (!hasStorage() || !sessionId) return;
  try {
    sessionStorage.removeItem(`${SESSION_PREFIX}${sessionId}`);
    const active = sessionStorage.getItem(ACTIVE_SESSION_KEY);
    if (active === sessionId) {
      sessionStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}
