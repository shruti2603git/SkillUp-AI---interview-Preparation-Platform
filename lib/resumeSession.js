// In-memory maps for current client session (holds live File handles and extracted text)
const extractedTextByResumeId = new Map();
const resumeFilesById = new Map();
const jobContextByResumeId = new Map();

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

