import Link from "next/link";

export default function GetStartedButton() {
  return (
    <div className="flex flex-col items-center gap-3">
      <Link
        href="/dashboard"
        className="rounded-lg bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
      >
        Get Started
      </Link>
      <p className="max-w-md text-center text-sm text-slate-600">
        Opens the demo workspace. Login is not implemented yet, so no account is
        required.
      </p>
    </div>
  );
}
