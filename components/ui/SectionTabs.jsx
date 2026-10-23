"use client";

import { Children, useState } from "react";

export default function SectionTabs({ labels, children }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const panels = Children.toArray(children);
  const activePanel = panels[activeIndex] ?? panels[0];

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {labels.map((label, index) => {
          const isActive = index === activeIndex;

          return (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveIndex(index)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                isActive
                  ? "bg-indigo-600 text-white"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {activePanel}
      </div>
    </div>
  );
}
