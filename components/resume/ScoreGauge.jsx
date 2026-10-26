"use client";

import { useEffect, useRef, useState } from "react";

export default function ScoreGauge({ score = 75 }) {
  const [pathLength, setPathLength] = useState(0);
  const pathRef = useRef(null);

  const percentage = Math.max(0, Math.min(100, Number(score) || 0)) / 100;

  useEffect(() => {
    if (pathRef.current) {
      setPathLength(pathRef.current.getTotalLength());
    }
  }, []);

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-40 h-20">
        <svg viewBox="0 0 100 50" className="w-full h-full">
          <defs>
            <linearGradient id="scoreGaugeGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#fca5a5" />
            </linearGradient>
          </defs>

          {/* Background arc */}
          <path
            d="M10,50 A40,40 0 0,1 90,50"
            fill="none"
            stroke="#e5e7eb"
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Foreground arc with rounded ends */}
          <path
            ref={pathRef}
            d="M10,50 A40,40 0 0,1 90,50"
            fill="none"
            stroke="url(#scoreGaugeGradient)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={pathLength || 126}
            strokeDashoffset={(pathLength || 126) * (1 - percentage)}
            style={{ transition: "stroke-dashoffset 0.8s ease-out" }}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
          <div className="text-base font-semibold pt-4 text-slate-900">{score}/100</div>
        </div>
      </div>
    </div>
  );
}
