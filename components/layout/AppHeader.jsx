"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getNavItemByPath } from "@/lib/navigation";
import { demoProfile } from "@/lib/mock/dashboard";
import { projectInfo } from "@/lib/mock/projectInfo";
import { MenuIcon } from "@/components/layout/NavIcons";

export default function AppHeader({ isMenuOpen, onMenuClick }) {
  const pathname = usePathname();
  const currentItem = getNavItemByPath(pathname);

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onMenuClick}
            className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
            aria-label={isMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={isMenuOpen}
            aria-controls="main-navigation"
          >
            <MenuIcon />
          </button>
          <Image
            src="/skillup-logo.jpg"
            alt="SkillUp AI logo"
            width={28}
            height={28}
            className="h-7 w-7 shrink-0 rounded-md object-contain"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {projectInfo.name}
            </p>
            <p className="truncate text-xs text-slate-500">{currentItem.label}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 sm:inline">
            Demo mode — no login
          </span>
          <Link
            href="/profile"
            className="hidden rounded-lg bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 sm:block"
          >
            {demoProfile.displayName}
          </Link>
        </div>
      </div>
    </header>
  );
}
