export async function extractResumeText(file) {
  if (!file || file.size === 0) {
    throw new Error("This file is empty and does not contain resume text.");
  }

  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  const arrayBuffer = await file.arrayBuffer();

  if (extension === ".pdf") {
    return extractPdfText(arrayBuffer);
  }

  if (extension === ".docx") {
    return extractDocxText(arrayBuffer);
  }

  throw new Error("Only PDF and DOCX files can be extracted.");
}

/**
 * Heals broken words caused by PDF kerning, font tracking, ligature splits,
 * and soft hyphens while preserving legitimate words, punctuation, dates,
 * emails, URLs, percentages, and technical skills.
 */
export function healBrokenWords(text) {
  if (!text) return "";

  // 1. Single non-word trailing letters separated by spurious kerning space
  // Examples: "Scienc e" -> "Science", "Colleg e" -> "College", "softwar e" -> "software", "performanc e" -> "performance", "larg e" -> "large"
  // Excludes 'a' and 'I' (which are valid standalone English words).
  // Excludes trailing period initials like "John D. Doe".
  let healed = text.replace(
    /\b([A-Za-z]{2,})\s+([bcdefghjklmnpqrstuvwxyz])\b(?!\.)/g,
    (match, prefix, suffix) => {
      const lower = prefix.toLowerCase();
      // Do not merge if prefix is a known standalone word like "no", "to", "so", "do", "go"
      if (lower === "no" || lower === "to" || lower === "so" || lower === "do" || lower === "go") {
        return match;
      }
      return prefix + suffix;
    }
  );

  // 2. Targeted stems ending with common suffixes where the stem is not an independent word
  // e.g. "monit or" -> "monitor", "monit oring" -> "monitoring"
  const stemSuffixPatterns = [
    // Stems starting with incomplete words (monit, coord, administr, optim, etc.)
    [/\b(monit)\s+(or(?:ing|ed|s)?)\b/gi, "$1$2"],
    [/\b(coord)\s+(inat(?:or|ing|ed|ion|e|ors)?)\b/gi, "$1$2"],
    [/\b(administr)\s+(at(?:or|ion|ive|e|ors)?)\b/gi, "$1$2"],
    [/\b(architect)\s+(ur(?:e|al)?)\b/gi, "$1$2"],
    [/\b(configur)\s+(at(?:ion|ed|ing|e)?)\b/gi, "$1$2"],
    [/\b(distribut)\s+(ed|ing|ion)\b/gi, "$1$2"],
    [/\b(implement)\s+(at(?:ion|ed|ing)?)\b/gi, "$1$2"],
    [/\b(optim)\s+(iz(?:ation|ed|ing|e)?)\b/gi, "$1$2"],
    [/\b(organ)\s+(iz(?:ation|ed|ing|e)?)\b/gi, "$1$2"],
    // Suffix "ment" or "ent" or "ement" when attached to incomplete stems like "developm", "manag", "requir"
    [/\b(developm|managm|requirm|departm|governm|engagm|enhancm|accomplishm)\s+(ent(?:s)?)\b/gi, "$1$2"],
    [/\b(develop|manag|requir|depart|govern|engag|enhanc|accomplish)\s+(ment(?:s)?)\b/gi, "$1$2"],
    [/\b(manag|arrang|acknowledg|engag|judg|lodg|enlarg)\s+(ement(?:s)?)\b/gi, "$1$2"],
    // Common compound technical words frequently split in PDF streams
    [/\b(data)\s+(base(?:s)?)\b/gi, "$1$2"],
    [/\b(front)\s+(end)\b/gi, "$1$2"],
    [/\b(back)\s+(end)\b/gi, "$1$2"],
    [/\b(full)\s+(stack)\b/gi, "$1$2"],
    [/\b(type)\s+(script)\b/gi, "$1$2"],
    [/\b(java)\s+(script)\b/gi, "$1$2"],
    [/\b(postgre)\s+(sql)\b/gi, "$1$2"],
    // Known Indian education institutions & proper noun ligature splits
    [/\bChh\s+atrapati\b/gi, "Chhatrapati"],
    [/\bShiva\s+ji\b/gi, "Shivaji"],
    [/\bMaha\s+raj\b/gi, "Maharaj"],
  ];

  for (const [pattern, replacement] of stemSuffixPatterns) {
    healed = healed.replace(pattern, replacement);
  }

  // 3. Fix words broken across line breaks with a trailing hyphen
  // e.g. "micro-\nservices" -> "microservices"
  healed = healed.replace(/([A-Za-z]{3,})-\s*\n\s*([A-Za-z]{3,})/g, "$1$2");

  // 4. Normalize clean whitespace (preserving single newlines and paragraph breaks)
  healed = healed
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return healed;
}

/**
 * Reconstructs lines within a block/column by sorting top-to-bottom and left-to-right,
 * and applying font-relative gap thresholding to avoid spurious spaces.
 */
function renderSingleColumn(items) {
  // Sort items primarily by Y descending (top to bottom), then X ascending (left to right)
  const sorted = [...items].sort((a, b) => {
    const yDiff = b.y - a.y;
    const tol = Math.min(a.height, b.height) * 0.4 || 3.5;
    if (Math.abs(yDiff) > tol) {
      return yDiff;
    }
    return a.x - b.x;
  });

  const lines = [];
  let currentLine = [];
  let currentY = null;
  let prevLineY = null;

  for (const item of sorted) {
    const tol = item.height * 0.4 || 3.5;
    if (currentY === null || Math.abs(currentY - item.y) <= tol) {
      currentLine.push(item);
      if (currentY === null) currentY = item.y;
    } else {
      if (prevLineY !== null && (prevLineY - currentY) > (item.height * 1.8)) {
        lines.push("");
      }
      lines.push(renderLine(currentLine));
      prevLineY = currentY;
      currentLine = [item];
      currentY = item.y;
    }
  }

  if (currentLine.length > 0) {
    if (prevLineY !== null && (prevLineY - currentY) > 18) {
      lines.push("");
    }
    lines.push(renderLine(currentLine));
  }

  return lines.join("\n");
}

function renderLine(lineItems) {
  lineItems.sort((a, b) => a.x - b.x);
  let lineStr = "";
  for (let i = 0; i < lineItems.length; i++) {
    const item = lineItems[i];
    if (i === 0) {
      lineStr = item.str;
    } else {
      const prev = lineItems[i - 1];
      const gap = item.x - prev.right;
      // Space width is typically ~0.25 - 0.33 * fontSize.
      // Any gap less than 0.2 * fontSize is kerning / tracking between letters.
      const spaceThreshold = Math.max(1.8, (prev.fontSize || 10) * 0.2);
      if (gap < spaceThreshold) {
        lineStr += item.str;
      } else {
        if (!lineStr.endsWith(" ") && !item.str.startsWith(" ")) {
          lineStr += " ";
        }
        lineStr += item.str;
      }
    }
  }
  return lineStr;
}

/**
 * Detects multi-column layout on a page and renders in natural human reading order:
 * Top headers -> Left column -> Right column -> Bottom footers.
 */
export function processPageItems(rawItems) {
  const items = rawItems
    .filter((it) => it && typeof it.str === "string" && it.str.trim().length > 0)
    .map((it) => {
      const fontSize = Math.hypot(it.transform[0], it.transform[1]) || it.height || 10;
      return {
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
        width: it.width,
        height: it.height || fontSize,
        fontSize,
        right: it.transform[4] + it.width,
      };
    });

  if (items.length === 0) return "";

  const minX = Math.min(...items.map((it) => it.x));
  const maxX = Math.max(...items.map((it) => it.right));
  const pageWidth = maxX - minX;

  // Search for vertical gutter candidates between 25% and 75% of page width
  let bestGutter = null;
  let maxScore = 0;

  for (let splitX = minX + pageWidth * 0.25; splitX <= minX + pageWidth * 0.75; splitX += 5) {
    const leftItems = items.filter((it) => it.right <= splitX);
    const rightItems = items.filter((it) => it.x >= splitX);
    const crossItems = items.filter((it) => it.x < splitX && it.right > splitX);

    let overlappingYCount = 0;
    for (const l of leftItems) {
      if (rightItems.some((r) => Math.abs(r.y - l.y) <= Math.max(l.height, r.height) * 1.2)) {
        overlappingYCount++;
      }
    }

    // Significant vertical overlap confirms a genuine 2-column layout
    if (overlappingYCount >= 3 && crossItems.length <= 2) {
      const score = overlappingYCount * 2 - crossItems.length * 3;
      if (score > maxScore) {
        maxScore = score;
        bestGutter = splitX;
      }
    }
  }

  let text = "";
  if (bestGutter) {
    const leftItems = items.filter((it) => it.right <= bestGutter);
    const rightItems = items.filter((it) => it.x >= bestGutter);
    const fullItems = items.filter((it) => it.x < bestGutter && it.right > bestGutter);

    const multiMaxY = Math.max(...[...leftItems, ...rightItems].map((it) => it.y));
    const multiMinY = Math.min(...[...leftItems, ...rightItems].map((it) => it.y));

    const topItems = fullItems.filter((it) => it.y >= multiMaxY);
    const bottomItems = fullItems.filter((it) => it.y < multiMinY);
    const midFull = fullItems.filter((it) => it.y < multiMaxY && it.y >= multiMinY);

    const parts = [];
    if (topItems.length > 0) parts.push(renderSingleColumn(topItems));
    if (midFull.length > 0) parts.push(renderSingleColumn(midFull));
    if (leftItems.length > 0) parts.push(renderSingleColumn(leftItems));
    if (rightItems.length > 0) parts.push(renderSingleColumn(rightItems));
    if (bottomItems.length > 0) parts.push(renderSingleColumn(bottomItems));

    text = parts.filter(Boolean).join("\n\n");
  } else {
    text = renderSingleColumn(items);
  }

  return healBrokenWords(text);
}

async function extractPdfText(arrayBuffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const document = await pdfjs.getDocument({
    data: arrayBuffer,
    standardFontDataUrl: "/standard_fonts/",
  }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = processPageItems(content.items);
    if (pageText) {
      pages.push(pageText);
    }
  }

  const text = pages.join("\n\n").trim();

  if (!text) {
    throw new Error(
      "No selectable text was found. This PDF may be scanned or image-only; OCR is not provided.",
    );
  }

  return text;
}

async function extractDocxText(arrayBuffer) {
  const mammoth = await import("mammoth/mammoth.browser");
  const result = await mammoth.extractRawText({ arrayBuffer });
  const rawText = result.value.trim();

  if (!rawText) {
    throw new Error("No readable text was found in this DOCX file.");
  }

  return healBrokenWords(rawText);
}
