const supportedSkills = [
  { label: "C Programming", patterns: [/\bc\s+programming\b/i, /\blanguage\s*:\s*c\b/i] },
  { label: "Java", patterns: [/\bjava\b/i] },
  { label: "Python", patterns: [/\bpython\b/i] },
  { label: "HTML", patterns: [/\bhtml\b/i] },
  { label: "CSS", patterns: [/\bcss\b/i] },
  { label: "JavaScript", patterns: [/\bjavascript\b/i] },
  { label: "ML", patterns: [/\bmachine\s+learning\b/i, /\bml\b/i] },
  { label: "SQL", patterns: [/\bsql\b/i] },
  { label: "MySQL", patterns: [/\bmysql\b/i] },
  { label: "DBMS", patterns: [/\bdbms\b/i, /\bdatabase\s+management\s+systems?\b/i] },
  { label: "DSA", patterns: [/\bdsa\b/i, /\bdata\s+structures?\s+and\s+algorithms?\b/i] },
  { label: "GitHub", patterns: [/\bgithub\b/i] },
  { label: "OS", patterns: [/\bos\b/i, /\boperating\s+systems?\b/i] },
  { label: "CN", patterns: [/\bcn\b/i, /\bcomputer\s+networks?\b/i] },
  { label: "OOPS", patterns: [/\boops\b/i, /\bobject[-\s]oriented\s+programming\b/i] },
];

export function extractSkills(text) {
  if (typeof text !== "string" || !text.trim()) {
    return [];
  }

  return supportedSkills
    .filter((skill) => skill.patterns.some((pattern) => pattern.test(text)))
    .map((skill) => skill.label);
}