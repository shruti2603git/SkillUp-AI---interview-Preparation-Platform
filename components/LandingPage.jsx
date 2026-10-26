import Image from "next/image";
import GetStartedButton from "@/components/GetStartedButton";
import { projectInfo } from "@/lib/mock/projectInfo";

export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Image
              src="/skillup-logo.jpg"
              alt="SkillUp AI logo"
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg object-contain"
            />
            <p className="text-lg font-semibold tracking-tight text-indigo-700">
              {projectInfo.name}
            </p>
          </div>
          <p className="hidden text-sm text-slate-500 sm:block">
            Final Year Academic Project
          </p>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="mb-6 flex justify-center">
          <Image
            src="/skillup-logo.jpg"
            alt="SkillUp AI logo"
            width={80}
            height={80}
            className="h-20 w-20 rounded-2xl object-contain shadow-sm ring-1 ring-slate-200"
            priority
          />
        </div>
        <p className="mb-4 rounded-full bg-indigo-50 px-4 py-1 text-xs font-medium uppercase tracking-wide text-indigo-700">
          Mock Interview Platform
        </p>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          {projectInfo.name}
        </h1>
        <p className="mt-4 text-lg font-medium text-indigo-700">
          {projectInfo.tagline}
        </p>
        <p className="mt-6 max-w-2xl text-base leading-7 text-slate-600">
          {projectInfo.description}
        </p>
        <div className="mt-10">
          <GetStartedButton />
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <p className="px-6 py-4 text-center text-sm text-slate-500">
          Phase 1 foundation — no login, database, or AI services yet.
        </p>
      </footer>
    </main>
  );
}
