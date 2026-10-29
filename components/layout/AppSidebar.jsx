"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { navItems } from "@/lib/navigation";
import { projectInfo } from "@/lib/mock/projectInfo";
import { CloseIcon, BackIcon, navIcons } from "@/components/layout/NavIcons";

export default function AppSidebar({
  isOpen,
  onClose,
  isExpanded,
  onToggle,
}) {
  const pathname = usePathname();

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && isOpen) {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <>
      {isOpen ? (
        <button
          type="button"
          aria-label="Close menu overlay"
          className="fixed inset-0 z-30 bg-slate-900/40 md:hidden"
          onClick={onClose}
        />
      ) : null}

      <aside
        id="main-navigation"
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 -translate-x-full flex-col border-r border-slate-200 bg-white shadow-xl transition-transform duration-200 md:sticky md:top-0 md:h-screen md:shrink-0 md:z-30 md:translate-x-0 md:shadow-none ${
          isOpen ? "translate-x-0" : ""
        } md:w-16 ${isExpanded ? "md:w-64" : ""}`}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-16 shrink-0 items-center border-b border-slate-200 px-2">
            <button
              type="button"
              onClick={onToggle}
              className={`flex min-w-0 items-center rounded-lg p-2 text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isExpanded ? "w-full gap-3" : "mx-auto"
              }`}
              aria-label={isExpanded ? "Collapse sidebar" : "Expand sidebar"}
              aria-expanded={isExpanded}
              aria-controls="main-navigation-list"
              title={isExpanded ? "Collapse sidebar" : "Expand sidebar"}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#020814] shadow-sm">
                <Image
                  src="/icon.png"
                  alt="SkillUp AI logo"
                  width={32}
                  height={32}
                  className="h-full w-full object-contain"
                />
              </div>
              {isExpanded ? (
                <span className="truncate text-left text-base font-semibold tracking-tight text-indigo-700">
                  {projectInfo.name}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="ml-auto rounded-lg p-2 text-slate-600 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 md:hidden"
              aria-label="Close menu"
            >
              <CloseIcon />
            </button>
          </div>

          <nav
            id="main-navigation-list"
            className={`flex-1 space-y-1 overflow-y-auto py-3 ${
              isExpanded ? "px-3" : "px-2"
            }`}
            aria-label="Main"
          >
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              const Icon = navIcons[item.href];

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  className={`relative flex items-center rounded-lg py-2.5 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isExpanded
                      ? "gap-3 px-3"
                      : "justify-center px-2"
                  } ${
                    isActive
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                  aria-label={item.label}
                  aria-current={isActive ? "page" : undefined}
                  title={isExpanded ? undefined : item.label}
                >
                  {isActive ? (
                    <span className="absolute -left-2 top-1/2 h-6 w-0.5 -translate-y-1/2 rounded-full bg-indigo-600" />
                  ) : null}
                  {Icon ? <Icon /> : null}
                  <span
                    className={`truncate transition-[max-width,opacity] duration-200 ${
                      isExpanded
                        ? "max-w-44 opacity-100"
                        : "pointer-events-none max-w-0 opacity-0"
                    }`}
                    aria-hidden={!isExpanded}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>

          <div
            className={`shrink-0 border-t border-slate-200 p-3 ${
              isExpanded ? "px-4" : "px-2"
            }`}
          >
            <Link
              href="/"
              onClick={onClose}
              className={`group flex items-center rounded-lg py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isExpanded ? "gap-3 px-2" : "justify-center"
              }`}
              aria-label="Back to landing page"
              title="Back to landing page"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center text-slate-500 transition-colors group-hover:text-indigo-600">
                <BackIcon className="h-5 w-5" />
              </div>
              <span
                className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ${
                  isExpanded
                    ? "max-w-44 opacity-100"
                    : "pointer-events-none max-w-0 opacity-0"
                }`}
                aria-hidden={!isExpanded}
              >
                Back to landing page
              </span>
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}
