import assert from "node:assert/strict";
import {
  createResumeAnalysisFingerprint,
  findMatchingResumeAnalysisInHistory,
  saveResumeAnalysisToHistory,
  getResumeAnalysisHistory,
  getResumeAnalysisById,
  clearCachedResumeAnalysis,
} from "../lib/resumeSession.js";

// Mock minimal browser sessionStorage
const storage = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
  get length() {
    return storage.size;
  },
  key: (i) => Array.from(storage.keys())[i] || null,
};

console.log("--- Starting Resume Analyzer Reset & Deduplication Tests ---");

// Helper mock feedback
function createMockFeedback(score = 85) {
  return {
    overallScore: score,
    ATS: {
      score,
      verdict: "Good",
    },
    strengths: ["Clear layout", "Strong technical background"],
    improvements: ["Add more quantitative metrics"],
  };
}

const sampleResumeA = `
Jane Doe
Software Engineer with 5+ years of experience in JavaScript, React, Node.js, and cloud systems.
Led full stack development of enterprise microservices and automated deployment pipelines.
Proficient in designing scalable RESTful APIs and optimizing database query performance.
`;

const sampleResumeB = `
John Smith
Data Scientist specializing in Machine Learning, Python, PyTorch, and NLP models.
Trained large language models and built automated feature extraction data pipelines.
Master's in Computer Science with a focus on artificial intelligence and statistics.
`;

// Test 1: Fingerprint creation is deterministic and normalizes job inputs
console.log("Test 1: Fingerprint generation & normalization...");
const fp1 = createResumeAnalysisFingerprint({
  resumeText: sampleResumeA,
  jobTitle: "Software Engineer",
  companyName: "Acme Corp",
  jobDescription: "Develop React and Node.js applications.",
});
const fp2 = createResumeAnalysisFingerprint({
  resumeText: sampleResumeA + "   ",
  jobTitle: "  software engineer  ",
  companyName: " acme corp ",
  jobDescription: "  Develop React and Node.js applications.  ",
});
assert.equal(fp1, fp2, "Fingerprints must match after trimming and lowercasing role/company");

// Test 2: Fingerprint changes when inputs differ
console.log("Test 2: Fingerprint changes when any input differs...");
const fpResumeDiff = createResumeAnalysisFingerprint({
  resumeText: sampleResumeB,
  jobTitle: "Software Engineer",
  companyName: "Acme Corp",
  jobDescription: "Develop React and Node.js applications.",
});
assert.notEqual(fp1, fpResumeDiff, "Changing resume content must change fingerprint");

const fpRoleDiff = createResumeAnalysisFingerprint({
  resumeText: sampleResumeA,
  jobTitle: "DevOps Engineer",
  companyName: "Acme Corp",
  jobDescription: "Develop React and Node.js applications.",
});
assert.notEqual(fp1, fpRoleDiff, "Changing job title must change fingerprint");

const fpCompanyDiff = createResumeAnalysisFingerprint({
  resumeText: sampleResumeA,
  jobTitle: "Software Engineer",
  companyName: "Beta LLC",
  jobDescription: "Develop React and Node.js applications.",
});
assert.notEqual(fp1, fpCompanyDiff, "Changing company must change fingerprint");

const fpJdDiff = createResumeAnalysisFingerprint({
  resumeText: sampleResumeA,
  jobTitle: "Software Engineer",
  companyName: "Acme Corp",
  jobDescription: "Manage AWS infrastructure and Kubernetes clusters.",
});
assert.notEqual(fp1, fpJdDiff, "Changing job description must change fingerprint");

// Clear session storage before testing history operations
sessionStorage.clear();

// Test 3: Save Resume A with Job A
console.log("Test 3: Saving first analysis to history...");
const originalAnalyzedAt = "2026-10-29T10:00:00.000Z";
const entry1 = saveResumeAnalysisToHistory({
  fileName: "Jane_Resume.pdf",
  jobTitle: "Software Engineer",
  companyName: "Acme Corp",
  jobDescription: "Develop React and Node.js applications.",
  feedback: createMockFeedback(85),
  analyzedAt: originalAnalyzedAt,
  lastUsedAt: originalAnalyzedAt,
  resumeText: sampleResumeA,
});

assert.ok(entry1?.id, "Entry should have an ID");
assert.equal(entry1.analyzedAt, originalAnalyzedAt);
assert.equal(entry1.lastUsedAt, originalAnalyzedAt);
assert.equal(getResumeAnalysisHistory().length, 1);

// Test 4: Save an unrelated analysis (Resume B)
console.log("Test 4: Saving distinct analysis (Resume B)...");
const entryB = saveResumeAnalysisToHistory({
  fileName: "John_Resume.pdf",
  jobTitle: "Data Scientist",
  companyName: "DeepTech",
  jobDescription: "Build NLP pipelines.",
  feedback: createMockFeedback(90),
  analyzedAt: "2026-10-29T11:00:00.000Z",
  lastUsedAt: "2026-10-29T11:00:00.000Z",
  resumeText: sampleResumeB,
});
assert.equal(getResumeAnalysisHistory().length, 2);
assert.equal(getResumeAnalysisHistory()[0].id, entryB.id, "Resume B should now be at the top");

// Test 5: Match finding in history before calling Gemini
console.log("Test 5: Finding matching analysis in history...");
const matchInputs = {
  resumeText: sampleResumeA,
  jobTitle: "software engineer",
  companyName: "Acme Corp",
  jobDescription: "Develop React and Node.js applications.",
};
const matched = findMatchingResumeAnalysisInHistory(matchInputs);
assert.ok(matched, "Should find matched history entry for identical inputs");
assert.equal(matched.id, entry1.id, "Matched entry should be entry1");

// Test 6: Repeat exact same combination -> Reuses entry, updates lastUsedAt, preserves original analyzedAt
console.log("Test 6: Repeating exact combination reuses entry & promotes to top...");
const newAccessTime = "2026-10-30T17:30:00.000Z";
const reused = saveResumeAnalysisToHistory({
  id: matched.id,
  fileName: "Jane_Resume.pdf",
  jobTitle: "Software Engineer",
  companyName: "Acme Corp",
  jobDescription: "Develop React and Node.js applications.",
  feedback: matched.feedback,
  analyzedAt: matched.analyzedAt,
  lastUsedAt: newAccessTime,
  fingerprint: matched.fingerprint,
  resumeText: sampleResumeA,
});

const historyAfterReuse = getResumeAnalysisHistory();
assert.equal(historyAfterReuse.length, 2, "History length must remain 2 (NO duplicate added)");
assert.equal(historyAfterReuse[0].id, entry1.id, "Entry 1 must be promoted to index 0");
assert.equal(historyAfterReuse[0].analyzedAt, originalAnalyzedAt, "Original analyzedAt must be preserved");
assert.equal(historyAfterReuse[0].lastUsedAt, newAccessTime, "lastUsedAt must be updated");
assert.equal(historyAfterReuse[1].id, entryB.id, "Resume B should be at index 1");

// Test 7: Duplicate consolidation if duplicates were previously present in history
console.log("Test 7: Consolidating pre-existing duplicates...");
// Artificially inject a duplicate entry into storage
const currentList = getResumeAnalysisHistory();
const duplicateCard = {
  ...currentList[0],
  id: "ranal_duplicate_test_123",
  analyzedAt: "2026-10-29T09:00:00.000Z",
};
sessionStorage.setItem("skillup_resume_analysis_history", JSON.stringify([duplicateCard, ...currentList]));
assert.equal(getResumeAnalysisHistory().length, 3, "Storage now artificially has 3 items including duplicate");

// Re-saving with matching fingerprint must consolidate the duplicates into 1 card at top
const consolidated = saveResumeAnalysisToHistory({
  id: entry1.id,
  fileName: "Jane_Resume.pdf",
  jobTitle: "Software Engineer",
  companyName: "Acme Corp",
  jobDescription: "Develop React and Node.js applications.",
  feedback: createMockFeedback(85),
  fingerprint: fp1,
});
const historyAfterConsolidation = getResumeAnalysisHistory();
assert.equal(historyAfterConsolidation.length, 2, "Duplicate was successfully pruned (consolidated to 2 items)");
assert.equal(historyAfterConsolidation[0].id, entry1.id, "Consolidated entry is at top");

// Test 8: Older records without fingerprint or lastUsedAt are preserved and accessible
console.log("Test 8: Older legacy records compatibility...");
const legacyRecord = {
  id: "ranal_legacy_old_456",
  fileName: "Old_Resume.pdf",
  jobTitle: "Legacy Analyst",
  companyName: "Old Corp",
  jobDescription: "Old JD",
  atsScore: 78,
  overallScore: 78,
  feedback: createMockFeedback(78),
  analyzedAt: "2026-09-01T12:00:00.000Z",
  // Notice: NO fingerprint, NO lastUsedAt
};
const listWithLegacy = [legacyRecord, ...getResumeAnalysisHistory()];
sessionStorage.setItem("skillup_resume_analysis_history", JSON.stringify(listWithLegacy));

const retrievedLegacy = getResumeAnalysisById("ranal_legacy_old_456");
assert.ok(retrievedLegacy, "Legacy record must be retrieved by ID");
assert.equal(retrievedLegacy.atsScore, 78);
assert.equal(retrievedLegacy.lastUsedAt, undefined, "Legacy record lacks lastUsedAt safely");

// Test 9: Simulate In-Flight Request Cancellation & Intentional Reset vs Real Timeout
console.log("Test 9: Intentional Reset vs Genuine Timeout simulation...");

// Simulation of frontend state machine in ResumeAnalyzer
function createAnalyzerSimulator() {
  let requestId = 0;
  let isIntentionalReset = false;
  let isSubmitting = false;
  let isAnalyzing = false;
  let error = "";
  let feedback = null;
  let hasSubmitted = false;

  async function mockSubmit({ shouldTimeout = false, delayMs = 50 }) {
    const currentRequestId = ++requestId;
    isIntentionalReset = false;
    isSubmitting = true;
    isAnalyzing = true;
    error = "";

    const controller = new AbortController();
    let timeoutFired = false;
    let timer = null;

    if (shouldTimeout) {
      timer = setTimeout(() => {
        timeoutFired = true;
        controller.abort(new Error("Request timed out"));
      }, 10);
    }

    try {
      // Simulate network request
      await new Promise((resolve, reject) => {
        const checkAbort = () => reject(controller.signal.reason || new Error("Aborted"));
        controller.signal.addEventListener("abort", checkAbort);

        setTimeout(() => {
          controller.signal.removeEventListener("abort", checkAbort);
          if (controller.signal.aborted) {
            checkAbort();
          } else {
            resolve({ feedback: createMockFeedback(88) });
          }
        }, delayMs);
      });

      if (requestId !== currentRequestId || isIntentionalReset) return;

      feedback = createMockFeedback(88);
      hasSubmitted = true;
    } catch (err) {
      if (requestId !== currentRequestId || isIntentionalReset) return;

      const isTimeout =
        controller.signal.reason?.message === "Request timed out" ||
        err?.message === "Request timed out";

      if (isTimeout) {
        error = "Resume analysis request timed out. Please check your network connection and try again.";
      } else if (err?.name === "AbortError") {
        return;
      } else {
        error = err?.message || "Resume analysis failed.";
      }
    } finally {
      if (requestId === currentRequestId) {
        isSubmitting = false;
        isAnalyzing = false;
      }
    }
  }

  function reset() {
    requestId += 1;
    isIntentionalReset = true;
    isSubmitting = false;
    isAnalyzing = false;
    error = "";
    feedback = null;
    hasSubmitted = false;
  }

  return {
    getState: () => ({ requestId, isIntentionalReset, isSubmitting, isAnalyzing, error, feedback, hasSubmitted }),
    mockSubmit,
    reset,
  };
}

// 9A: Reset while analyzing
const sim1 = createAnalyzerSimulator();
const submitPromise1 = sim1.mockSubmit({ delayMs: 100 });
// User clicks reset at 20ms while request is still running
await new Promise((r) => setTimeout(r, 20));
sim1.reset();
await submitPromise1;

const stateAfterReset = sim1.getState();
assert.equal(stateAfterReset.error, "", "Error MUST be empty after intentional reset (NO timeout notice)");
assert.equal(stateAfterReset.isAnalyzing, false, "isAnalyzing must be false");
assert.equal(stateAfterReset.feedback, null, "feedback must be null");
assert.equal(stateAfterReset.hasSubmitted, false, "hasSubmitted must be false");

// 9B: Can immediately start a new analysis after Reset
const submitPromise2 = sim1.mockSubmit({ delayMs: 30 });
await submitPromise2;
const stateAfterNewAnalysis = sim1.getState();
assert.equal(stateAfterNewAnalysis.error, "", "No error on fresh analysis");
assert.equal(stateAfterNewAnalysis.hasSubmitted, true, "New analysis completed successfully");
assert.ok(stateAfterNewAnalysis.feedback, "New feedback received");

// 9C: Genuine timeout error IS reported
const sim2 = createAnalyzerSimulator();
await sim2.mockSubmit({ shouldTimeout: true, delayMs: 80 });
const stateAfterRealTimeout = sim2.getState();
assert.equal(
  stateAfterRealTimeout.error,
  "Resume analysis request timed out. Please check your network connection and try again.",
  "Genuine timeout MUST show timeout error message"
);

console.log("All 9 test suites passed successfully!");
