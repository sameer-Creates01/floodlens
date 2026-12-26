"use client";

import { AlertTriangle, PhoneCall } from "lucide-react";
import { SAFETY_CONSTANTS } from "@/lib/types";

export function SafetyBar({ mockAiActive }: { mockAiActive?: boolean }) {
  return (
    <header className="shrink-0 z-30 bg-slate-950 text-white shadow-md">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800">
        <div className="flex items-center gap-1.5 min-w-0">
          <AlertTriangle
            className="w-4 h-4 shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <p className="text-[12px] font-bold tracking-tight truncate">
            {SAFETY_CONSTANTS.AVOID_MESSAGE}
          </p>
        </div>
        <a
          id="emergency-112-link"
          href={`tel:${SAFETY_CONSTANTS.EMERGENCY_NUMBER}`}
          className="shrink-0 inline-flex items-center gap-1 rounded-full bg-red-600 hover:bg-red-700 active:bg-red-800 px-2.5 py-1 text-[11px] font-extrabold text-white transition-colors"
        >
          <PhoneCall className="w-3 h-3" aria-hidden="true" />
          <span>Emergency {SAFETY_CONSTANTS.EMERGENCY_NUMBER}</span>
        </a>
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white text-slate-900 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white text-xs font-extrabold"
            aria-hidden="true"
          >
            FL
          </span>
          <div className="leading-tight min-w-0">
            <h1 className="text-[15px] font-extrabold tracking-tight text-slate-950 truncate">
              FloodLens
            </h1>
            <p className="text-[10px] font-medium text-slate-500 truncate">
              Delhi live flood map · Sample Demo pins stay active
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {mockAiActive && (
            <span
              id="mock-ai-header-badge"
              className="rounded-md bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
              title="GEMINI_API_KEY is not configured in local dev. Never used in production."
            >
              Mock AI
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
