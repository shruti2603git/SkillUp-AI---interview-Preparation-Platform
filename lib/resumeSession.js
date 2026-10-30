// In-memory maps for current client session (holds live File handles and extracted text)
const extractedTextByResumeId = new Map();
const resumeFilesById = new Map();
const jobContextByResumeId = new Map();
const resumeAnalysisCache = new Map();
const MAX_CACHED_ANALYSES = 15;

let activeResumeRef = null;
let globalJobContext = {
  jobTitle: "",
  companyName: "",
  jobDescription: "",
};

function hasStorage() {
  try {
    return typeof sessionStorage !== "undefined";
  } catch {
    return false;
  }
}

/**
 * Creates a stable, deterministic resume ID from a File object.
 */
export function createResumeId(file) {
  if (!file) return "";
  return `${file.name}-${file.size}-${file.lastModified}`;
}

export function setResumeFile(resumeId, file) {
  if (!resumeId || !file) return;
  resumeFilesById.set(resumeId, file);
}

export function getResumeFile(resumeId) {
  if (!resumeId) return null;
  return resumeFilesById.get(resumeId) ?? null;
}

export function removeResumeFile(resumeId) {
  if (!resumeId) return;
  resumeFilesById.delete(resumeId);
}

export function setExtractedResumeText(resumeId, text) {
  if (!resumeId) return;
  const safeText = typeof text === "string" ? text : "";
  extractedTextByResumeId.set(resumeId, safeText);

  // Sync to sessionStorage so text survives soft refresh and tab navigation
  if (hasStorage() && safeText) {
    try {
      sessionStorage.setItem(`skillup_resume_text_${resumeId}`, safeText);
    } catch {
      // quota or storage disabled
    }
  }
}

export function getExtractedResumeText(resumeId) {
  if (!resumeId) return "";
  const inMemory = extractedTextByResumeId.get(resumeId);
  if (inMemory) return inMemory;

  // Fallback to sessionStorage hydration
  if (hasStorage()) {
    try {
      const stored = sessionStorage.getItem(`skillup_resume_text_${resumeId}`);
      if (stored) {
        extractedTextByResumeId.set(resumeId, stored);
        return stored;
      }
    } catch {
      // ignore
    }
  }
  return "";
}

export function removeExtractedResumeText(resumeId) {
  if (!resumeId) return;
  extractedTextByResumeId.delete(resumeId);
  jobContextByResumeId.delete(resumeId);
  clearCachedResumeAnalysis();

  if (hasStorage()) {
    try {
      sessionStorage.removeItem(`skillup_resume_text_${resumeId}`);
      sessionStorage.removeItem(`skillup_job_context_${resumeId}`);
    } catch {
      // ignore
    }
  }
}

/**
 * Computes a compact, deterministic FNV-1a 64-bit-style hex fingerprint over resume
 * text and analysis settings so cache keys never store raw resume content.
 */
export function createResumeAnalysisFingerprint({
  resumeText = "",
  jobTitle = "",
  companyName = "",
  jobDescription = "",
} = {}) {
  const normResume = typeof resumeText === "string" ? resumeText.trim() : "";
  const normRole = typeof jobTitle === "string" ? jobTitle.trim().toLowerCase() : "";
  const normCompany =
    typeof companyName === "string" ? companyName.trim().toLowerCase() : "";
  const normJd =
    typeof jobDescription === "string" ? jobDescription.trim().toLowerCase() : "";

  const payload = `${normResume.length}|${normRole}|${normCompany}|${normJd.length}|${normJd}|${normResume}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `ra_v1_${normResume.length}_${hex1}${hex2}`;
}

/**
 * Searches the saved resume analysis history for an entry with an identical
 * resume content and normalized job information fingerprint.
 * Returns the matching valid history item, or null if none exists.
 */
export function findMatchingResumeAnalysisInHistory(inputs = {}) {
  if (!inputs?.resumeText || String(inputs.resumeText).trim().length < 50) {
    return null;
  }
  const targetFingerprint =
    inputs.fingerprint || createResumeAnalysisFingerprint(inputs);

  const history = getResumeAnalysisHistory();
  if (!Array.isArray(history) || history.length === 0) return null;

  for (const item of history) {
    if (!item || typeof item !== "object") continue;
    if (item.fingerprint && item.fingerprint === targetFingerprint) {
      if (isValidAnalysisFeedback(item.feedback)) {
        return item;
      }
    }
  }

  return null;
}

/**
 * Retrieves a validated cached resume analysis for identical resume content and job settings.
 * Returns null if not cached or if inputs have changed.
 */
export function getCachedResumeAnalysis(inputs = {}) {
  if (!inputs?.resumeText || String(inputs.resumeText).trim().length < 50) {
    return null;
  }
  const key = createResumeAnalysisFingerprint(inputs);
  if (resumeAnalysisCache.has(key)) {
    return resumeAnalysisCache.get(key);
  }

  if (hasStorage()) {
    try {
      const raw = sessionStorage.getItem(`skillup_analysis_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.feedback) {
          resumeAnalysisCache.set(key, parsed);
          return parsed;
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Caches a validated resume analysis result for the exact input fingerprint.
 * Never caches failed or unvalidated responses, and never stores raw resume text in the cache entry.
 */
export function setCachedResumeAnalysis(
  inputs = {},
  { feedback, mock = false, model = "" } = {}
) {
  if (
    !inputs?.resumeText ||
    String(inputs.resumeText).trim().length < 50 ||
    !feedback ||
    typeof feedback !== "object" ||
    typeof feedback.overallScore !== "number"
  ) {
    return;
  }

  const key = createResumeAnalysisFingerprint(inputs);
  const entry = {
    feedback,
    mock: Boolean(mock),
    model: String(model || ""),
    cachedAt: new Date().toISOString(),
  };

  if (resumeAnalysisCache.size >= MAX_CACHED_ANALYSES) {
    const oldestKey = resumeAnalysisCache.keys().next().value;
    if (oldestKey) resumeAnalysisCache.delete(oldestKey);
  }
  resumeAnalysisCache.set(key, entry);

  if (hasStorage()) {
    try {
      sessionStorage.setItem(`skillup_analysis_${key}`, JSON.stringify(entry));
    } catch {
      // ignore storage quota errors
    }
  }
}

/**
 * Clears cached resume analysis entries.
 */
export function clearCachedResumeAnalysis() {
  resumeAnalysisCache.clear();
  if (hasStorage()) {
    try {
      const keysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith("skillup_analysis_")) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {
      // ignore
    }
  }
}

/**
 * Stores shared job context (jobTitle, companyName, jobDescription) associated
 * with a resume or generally for the active session.
 */
export function setSharedJobContext({
  resumeId,
  jobTitle = "",
  companyName = "",
  jobDescription = "",
} = {}) {
  const context = {
    jobTitle: typeof jobTitle === "string" ? jobTitle.trim() : "",
    companyName: typeof companyName === "string" ? companyName.trim() : "",
    jobDescription: typeof jobDescription === "string" ? jobDescription.trim() : "",
  };

  globalJobContext = { ...context };

  if (resumeId) {
    jobContextByResumeId.set(resumeId, context);
  }

  if (hasStorage()) {
    try {
      sessionStorage.setItem("skillup_shared_job_context", JSON.stringify(context));
      if (resumeId) {
        sessionStorage.setItem(
          `skillup_job_context_${resumeId}`,
          JSON.stringify(context)
        );
      }
    } catch {
      // ignore
    }
  }
}

/**
 * Retrieves shared job context, checking resume-specific store, then session-wide store.
 */
export function getSharedJobContext(resumeId) {
  if (resumeId && jobContextByResumeId.has(resumeId)) {
    return jobContextByResumeId.get(resumeId);
  }

  if (hasStorage()) {
    try {
      if (resumeId) {
        const stored = sessionStorage.getItem(`skillup_job_context_${resumeId}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          jobContextByResumeId.set(resumeId, parsed);
          return parsed;
        }
      }

      const globalStored = sessionStorage.getItem("skillup_shared_job_context");
      if (globalStored) {
        const parsed = JSON.parse(globalStored);
        globalJobContext = { ...parsed };
        return parsed;
      }
    } catch {
      // ignore
    }
  }

  return globalJobContext;
}

/**
 * Tracks the most recently active resume reference (ID and filename) across platform sections.
 */
export function setActiveResumeRef({ resumeId, fileName } = {}) {
  activeResumeRef = {
    resumeId: resumeId || "",
    fileName: fileName || "",
  };

  if (hasStorage()) {
    try {
      sessionStorage.setItem(
        "skillup_active_resume_ref",
        JSON.stringify(activeResumeRef)
      );
    } catch {
      // ignore
    }
  }
}

export function getActiveResumeRef() {
  if (activeResumeRef?.resumeId) {
    return activeResumeRef;
  }

  if (hasStorage()) {
    try {
      const stored = sessionStorage.getItem("skillup_active_resume_ref");
      if (stored) {
        activeResumeRef = JSON.parse(stored);
        return activeResumeRef;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

let globalInterviewSetupConfig = null;

/**
 * Stores the validated interview setup configuration for the current session.
 */
export function setInterviewSetupConfig(config) {
  if (!config || typeof config !== "object") return;
  globalInterviewSetupConfig = { ...config };

  if (hasStorage()) {
    try {
      sessionStorage.setItem(
        "skillup_interview_setup_config",
        JSON.stringify(config)
      );
    } catch {
      // ignore
    }
  }
}

/**
 * Retrieves the stored interview setup configuration.
 */
export function getInterviewSetupConfig() {
  if (globalInterviewSetupConfig) {
    return globalInterviewSetupConfig;
  }

  if (hasStorage()) {
    try {
      const stored = sessionStorage.getItem("skillup_interview_setup_config");
      if (stored) {
        globalInterviewSetupConfig = JSON.parse(stored);
        return globalInterviewSetupConfig;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

const RESUME_ANALYSIS_HISTORY_KEY = "skillup_resume_analysis_history";
let resumeAnalysisSeq = 0;

/**
 * Creates a unique identifier for a saved resume analysis entry.
 */
export function createResumeAnalysisId() {
  resumeAnalysisSeq += 1;
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `ranal_${timestamp}_${resumeAnalysisSeq}_${random}`;
}

/**
 * Validates whether a feedback object has sufficient structure and scores to be saved.
 */
export function isValidAnalysisFeedback(feedback) {
  if (!feedback || typeof feedback !== "object") return false;
  const hasOverall =
    typeof feedback.overallScore === "number" &&
    !Number.isNaN(feedback.overallScore);
  const hasAts =
    typeof feedback.ATS?.score === "number" &&
    !Number.isNaN(feedback.ATS.score);
  return hasOverall && hasAts;
}

/**
 * Saves a successfully analyzed resume result to Resume Analysis History.
 * If an identical analysis (matching fingerprint) already exists in history:
 * - Reuses the entry without adding duplicates.
 * - Consolidates any existing duplicate entries for the same fingerprint.
 * - Preserves the original `analyzedAt` timestamp.
 * - Updates `lastUsedAt` to the current time.
 * - Promotes the entry to the top of the history list.
 * Returns the saved entry, or null if validation fails.
 */
export function saveResumeAnalysisToHistory({
  id = "",
  fileName = "",
  resumeId = "",
  jobTitle = "",
  companyName = "",
  jobDescription = "",
  feedback = null,
  isMock = false,
  model = "",
  analyzedAt = "",
  lastUsedAt = "",
  fingerprint = "",
  resumeText = "",
} = {}) {
  if (!isValidAnalysisFeedback(feedback)) {
    return null;
  }

  const computedFp =
    fingerprint ||
    (resumeText
      ? createResumeAnalysisFingerprint({
          resumeText,
          jobTitle,
          companyName,
          jobDescription,
        })
      : "");

  const timestamp = analyzedAt || new Date().toISOString();
  const atsScore =
    typeof feedback.ATS?.score === "number"
      ? feedback.ATS.score
      : feedback.overallScore;

  if (!hasStorage()) {
    return {
      id: (typeof id === "string" && id.trim()) || createResumeAnalysisId(),
      fileName: (typeof fileName === "string" && fileName.trim()) || "Resume.pdf",
      resumeId: typeof resumeId === "string" ? resumeId : "",
      jobTitle: typeof jobTitle === "string" ? jobTitle.trim() : "",
      companyName: typeof companyName === "string" ? companyName.trim() : "",
      jobDescription:
        typeof jobDescription === "string" ? jobDescription.trim() : "",
      atsScore,
      overallScore: feedback.overallScore,
      feedback,
      isMock: Boolean(isMock),
      model: typeof model === "string" ? model : "",
      analyzedAt: timestamp,
      lastUsedAt: lastUsedAt || timestamp,
      fingerprint: computedFp,
    };
  }

  try {
    const raw = sessionStorage.getItem(RESUME_ANALYSIS_HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];

    // Search for existing entry: prioritize explicit ID match, then fingerprint match
    let existingEntry = null;
    let matchIdx = -1;

    if (id) {
      matchIdx = safeList.findIndex((item) => item && item.id === id);
    }
    if (matchIdx < 0 && computedFp) {
      matchIdx = safeList.findIndex(
        (item) => item && item.fingerprint && item.fingerprint === computedFp
      );
    }

    if (matchIdx >= 0) {
      existingEntry = safeList[matchIdx];
    }

    const entryId =
      (typeof id === "string" && id.trim()) ||
      existingEntry?.id ||
      createResumeAnalysisId();

    // Preserve original analyzedAt from existing entry if present
    const originalAnalyzedAt = existingEntry?.analyzedAt || timestamp;
    // Update lastUsedAt: use provided or current timestamp
    const updatedLastUsedAt = lastUsedAt || new Date().toISOString();

    const mergedEntry = {
      id: entryId,
      fileName:
        (typeof fileName === "string" && fileName.trim()) ||
        existingEntry?.fileName ||
        "Resume.pdf",
      resumeId:
        typeof resumeId === "string" && resumeId
          ? resumeId
          : existingEntry?.resumeId || "",
      jobTitle:
        typeof jobTitle === "string"
          ? jobTitle.trim()
          : existingEntry?.jobTitle || "",
      companyName:
        typeof companyName === "string"
          ? companyName.trim()
          : existingEntry?.companyName || "",
      jobDescription:
        typeof jobDescription === "string"
          ? jobDescription.trim()
          : existingEntry?.jobDescription || "",
      atsScore,
      overallScore: feedback.overallScore,
      feedback,
      isMock: Boolean(isMock),
      model: typeof model === "string" ? model : existingEntry?.model || "",
      analyzedAt: originalAnalyzedAt,
      lastUsedAt: updatedLastUsedAt,
      fingerprint: computedFp || existingEntry?.fingerprint || "",
    };

    // Remove any entries that match either entryId or computedFp (consolidates existing duplicates)
    const filteredList = safeList.filter((item) => {
      if (!item || typeof item !== "object") return false;
      if (item.id === entryId) return false;
      if (computedFp && item.fingerprint === computedFp) return false;
      return true;
    });

    // Move / promote the consolidated entry to the top
    filteredList.unshift(mergedEntry);

    sessionStorage.setItem(
      RESUME_ANALYSIS_HISTORY_KEY,
      JSON.stringify(filteredList)
    );
    return mergedEntry;
  } catch (err) {
    console.warn("Failed to save resume analysis to history:", err);
    return null;
  }
}

/**
 * Retrieves all saved resume analyses from history (newest first).
 */
export function getResumeAnalysisHistory() {
  if (!hasStorage()) return [];

  try {
    const raw = sessionStorage.getItem(RESUME_ANALYSIS_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && typeof item === "object" && item.id
    );
  } catch (err) {
    console.warn("Failed to retrieve resume analysis history:", err);
    return [];
  }
}

/**
 * Retrieves a single saved resume analysis entry by ID.
 */
export function getResumeAnalysisById(id) {
  if (!id || typeof id !== "string" || !id.trim()) return null;
  const cleanId = id.trim();
  const history = getResumeAnalysisHistory();
  const match = history.find((item) => item && item.id === cleanId);
  return match || null;
}

const RESUME_LIST_STORAGE_KEY = "skillup_resumes_list";

/**
 * Saves resume metadata to sessionStorage so the resume list survives
 * navigation between platform routes within the session.
 */
export function saveSessionResumeList(resumes) {
  if (!hasStorage() || !Array.isArray(resumes)) return;
  try {
    const serializable = resumes.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      size: r.size,
      dateAdded: r.dateAdded,
    }));
    sessionStorage.setItem(RESUME_LIST_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Retrieves saved resume metadata from sessionStorage.
 */
export function getSessionResumeList() {
  if (!hasStorage()) return [];
  try {
    const raw = sessionStorage.getItem(RESUME_LIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Removes a specific resume entry from the saved resume list in sessionStorage.
 */
export function removeSessionResumeListItem(resumeId) {
  if (!hasStorage() || !resumeId) return;
  try {
    const current = getSessionResumeList();
    const filtered = current.filter((r) => r.id !== resumeId);
    sessionStorage.setItem(RESUME_LIST_STORAGE_KEY, JSON.stringify(filtered));
  } catch {
    // ignore
  }
}

