"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Optional local-only camera preview for candidate self-awareness.
 * Strictly local: No frames are captured, processed, or uploaded.
 */
export default function CameraPreview({ isEnabled, onToggle }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function startCamera() {
      if (!isEnabled) {
        stopCamera();
        return;
      }

      if (!navigator?.mediaDevices?.getUserMedia) {
        setError("Camera access is not supported by your browser.");
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: "user",
          },
          audio: false, // Audio is managed separately by speech recognizer
        });

        if (!isMounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        if (!isMounted) return;
        if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
          setError("Camera permission was denied. You can proceed with voice-only interview.");
        } else {
          setError("Could not access camera. You can proceed with voice-only interview.");
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    startCamera();

    return () => {
      isMounted = false;
      stopCamera();
    };
  }, [isEnabled, stopCamera]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m22 8-6 4 6 4V8Z" />
              <rect width="14" height="12" x="2" y="6" rx="2" ry="2" />
            </svg>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Camera Preview <span className="text-[10px] font-normal text-slate-500">(Optional)</span>
            </h3>
            <p className="text-[11px] text-slate-500">
              Local self-view only. Video is never recorded or transmitted.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggle}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
            isEnabled ? "bg-indigo-600" : "bg-slate-300"
          }`}
          role="switch"
          aria-checked={isEnabled}
          aria-label="Toggle camera preview"
        >
          <span
            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
              isEnabled ? "translate-x-4" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      {isEnabled && (
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-950 aspect-video relative flex items-center justify-center">
          {isLoading && (
            <div className="flex flex-col items-center gap-1.5 text-xs text-slate-400">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
              <span>Starting camera preview...</span>
            </div>
          )}

          {error && !isLoading && (
            <div className="p-4 text-center text-xs text-rose-300">
              <p>{error}</p>
              <button
                type="button"
                onClick={onToggle}
                className="mt-2 text-[11px] font-medium text-slate-300 underline hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover transform -scale-x-100 ${
              isLoading || error ? "hidden" : "block"
            }`}
          />

          {!isLoading && !error && (
            <div className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
              Local Self-View Only
            </div>
          )}
        </div>
      )}
    </div>
  );
}
