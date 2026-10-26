export function CheckIcon({ className = "w-5 h-5 text-emerald-600" }) {
  return (
    <svg
      viewBox="0 0 20 19"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6.25 9.5L8.75 12L13.75 7M18.3333 9.5C18.3333 14.1024 14.6024 17.8333 10 17.8333C5.39763 17.8333 1.66667 14.1024 1.66667 9.5C1.66667 4.89763 5.39763 1.16667 10 1.16667C14.6024 1.16667 18.3333 4.89763 18.3333 9.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WarningIcon({ className = "w-5 h-5 text-amber-500" }) {
  return (
    <svg
      viewBox="0 0 20 17"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M10 12.6667H10.0083M10 6V9.33333M8.57502 1.71667C8.72358 1.47175 8.93275 1.26927 9.18235 1.12874C9.43196 0.988206 9.71357 0.91438 10 0.91438C10.2865 0.91438 10.5681 0.988206 10.8177 1.12874C11.0673 1.26927 11.2765 1.47175 11.425 1.71667L18.4834 13.5C18.6289 13.752 18.7059 14.0378 18.7067 14.3288C18.7075 14.6198 18.6321 14.906 18.488 15.1588C18.3439 15.4116 18.1361 15.6223 17.8853 15.7699C17.6344 15.9175 17.3494 15.9968 17.0583 16H2.94168C2.65068 15.9968 2.36559 15.9175 2.11477 15.7699C1.86396 15.6223 1.65615 15.4116 1.51204 15.1588C1.36793 14.906 1.29253 14.6198 1.29334 14.3288C1.29416 14.0378 1.37116 13.752 1.51668 13.5L8.57502 1.71667Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AtsBadgeIcon({ score }) {
  const isGood = score > 69;
  const isMedium = score > 49;
  const bgGradient = isGood
    ? "from-emerald-400 to-teal-700"
    : isMedium
      ? "from-amber-400 to-yellow-600"
      : "from-rose-400 to-red-600";

  return (
    <div
      className={`w-10 h-10 rounded-xl bg-gradient-to-br ${bgGradient} flex items-center justify-center shadow-sm text-white shrink-0`}
      aria-hidden="true"
    >
      {isGood ? (
        <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6 stroke-current stroke-2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      ) : isMedium ? (
        <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6 stroke-current stroke-2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6 stroke-current stroke-2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      )}
    </div>
  );
}

export function ChevronDownIcon({ className = "w-5 h-5" }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  );
}
