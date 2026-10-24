export const MAX_RESUME_FILE_SIZE = 10 * 1024 * 1024;

const allowedTypes = {
  ".pdf": ["application/pdf"],
  ".docx": [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
};

export function getFileExtension(fileName) {
  return fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
}

export function getFileTypeLabel(extension) {
  return extension === ".pdf" ? "PDF" : "DOCX";
}

export function validateResumeFile(file) {
  const extension = getFileExtension(file.name);

  if (!allowedTypes[extension]) {
    return "Only PDF and DOCX files are supported.";
  }

  if (file.type && !allowedTypes[extension].includes(file.type)) {
    return `The MIME type for ${file.name} does not match its file extension.`;
  }

  if (file.size > MAX_RESUME_FILE_SIZE) {
    return "Each resume must be 10 MB or smaller.";
  }

  return null;
}
