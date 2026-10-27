function iconClassName(className) {
  return className ?? "h-5 w-5 shrink-0";
}

export function DashboardIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ResumesIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 3.75h7.5L19 8.25v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.75a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path d="M14.5 3.75V8.5H19M9 12.5h6M9 16h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function AnalyzerIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.25" stroke="currentColor" strokeWidth="1.7" />
      <path d="m15.5 15.5 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function InterviewIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 7.5A2.5 2.5 0 0 1 7.5 5h9A2.5 2.5 0 0 1 19 7.5v6A2.5 2.5 0 0 1 16.5 16H13l-3.5 3.2V16H7.5A2.5 2.5 0 0 1 5 13.5v-6Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AptitudeIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8 17V7m4 10V11m4 6V9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function AnalyticsIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 19h16M6 16l4-5 3 3 5-7"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ProfileIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.25" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M5.5 19.25c.9-3.1 3.4-4.75 6.5-4.75s5.6 1.65 6.5 4.75"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MenuIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function CloseIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m7 7 10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function MoreIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="6" cy="12" r="1.3" fill="currentColor" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" />
    </svg>
  );
}

export function BackIcon({ className }) {
  return (
    <svg className={iconClassName(className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M19 12H5m7-7-7 7 7 7"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const navIcons = {
  "/dashboard": DashboardIcon,
  "/resumes": ResumesIcon,
  "/resume-analyzer": AnalyzerIcon,
  "/interview-practice": InterviewIcon,
  "/aptitude-tests": AptitudeIcon,
  "/analytics": AnalyticsIcon,
  "/profile": ProfileIcon,
};
