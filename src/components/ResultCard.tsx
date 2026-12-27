"use client";

import {
  AlertTriangle,
  CloudRain,
  MapPin,
  PhoneCall,
  Users,
  Waves,
  X,
} from "lucide-react";
import {
  DEPTH_META,
  RISK_COLORS,
  SAFETY_CONSTANTS,
  type FloodReportPublic,
  type RiskBreakdown,
} from "@/lib/types";

interface ResultCardProps {
  report: FloodReportPublic;
  breakdown?: RiskBreakdown | null;
  onClose: () => void;
}

function formatExpiry(report: FloodReportPublic): string {
  if (report.is_demo || report.expires_at === null) {
    return "Sample data · Never expires";
  }
  const ms = Date.parse(report.expires_at) - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return "Expiring soon";
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `Expires in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `Expires in ${hrs}h ${rem}m`;
}

export function ResultCard({ report, breakdown, onClose }: ResultCardProps) {
  const depthInfo = DEPTH_META[report.depth_class];
  const color = RISK_COLORS[report.risk_rating];

  const baseScore = breakdown?.baseScore ?? depthInfo.baseScore;
  const rainBonus =
    breakdown?.rainBonus ??
    (!report.rain_unavailable &&
    report.rain_mm_3h !== null &&
    report.rain_mm_3h > SAFETY_CONSTANTS.RAIN_THRESHOLD_MM
      ? 10
      : 0);
  const clusterBonus =
    breakdown?.clusterBonus ??
    (report.nearby_count_3h >= SAFETY_CONSTANTS.CLUSTER_MIN_OTHER_DEVICES
      ? 10
      : 0);

  return (
    <section
      id="report-result-card"
      role="dialog"
      aria-label="Flood report details"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg rounded-t-2xl bg-white shadow-[0_-8px_32px_rgba(15,23,42,0.24)] border-t border-slate-200 max-h-[82dvh] flex flex-col"
    >
      <div className="flex items-center justify-center pt-2 pb-1 shrink-0">
        <div className="h-1 w-10 rounded-full bg-slate-300" />
      </div>

      <div className="flex items-start justify-between gap-2 px-4 pb-2 shrink-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span
              className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-extrabold text-white"
              style={{ backgroundColor: color }}
            >
              {report.risk_label}
            </span>

            {report.is_demo && (
              <span className="inline-flex items-center rounded-md bg-slate-900 text-yellow-200 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide">
                Demo · Sample data
              </span>
            )}

            {report.ai_source === "mock" && !report.is_demo && (
              <span className="inline-flex items-center rounded-md bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                Mock AI
              </span>
            )}

            {report.moving_water && (
              <span className="inline-flex items-center gap-1 rounded-md bg-red-100 text-red-900 border border-red-300 px-2 py-0.5 text-[10px] font-bold">
                <Waves className="w-3 h-3" aria-hidden="true" />
                Moving water
              </span>
            )}
          </div>

          <h2 className="text-[16px] font-extrabold text-slate-950 leading-snug">
            {report.area_label ?? `${depthInfo.label} flood report`}
          </h2>
          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>
              {report.lat.toFixed(4)}, {report.lng.toFixed(4)} · {formatExpiry(report)}
            </span>
          </p>
        </div>

        <button
          id="close-result-card"
          type="button"
          onClick={onClose}
          aria-label="Close report card"
          className="shrink-0 rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="overflow-y-auto px-4 pb-3 space-y-3 floodlens-sheet-scroll">
        {/* Photo preview */}
        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 aspect-[16/9]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={report.image_url}
            alt={report.area_label ?? "Submitted street flood photo"}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Special override / uncertainty notices */}
        {report.moving_water_override && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 flex items-start gap-2 text-red-950">
            <Waves className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
            <p className="text-[12px] leading-snug">
              <strong>Always High risk:</strong> Moving water can sweep away pedestrians and two-wheelers, so it is rated High even if depth or confidence is low
              {report.low_confidence ? " (image confidence was low)." : "."}
            </p>
          </div>
        )}

        {report.low_confidence && !report.moving_water_override && (
          <div className="rounded-xl bg-slate-100 border border-slate-300 p-2.5 flex items-start gap-2 text-slate-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-slate-600" aria-hidden="true" />
            <p className="text-[12px] leading-snug">
              <strong>Uncertain ({Math.round(report.confidence * 100)}% confidence):</strong>{" "}
              Photo clarity is too low for a reliable risk rating. Treat as hazardous and avoid entering.
            </p>
          </div>
        )}

        {/* Deterministic Risk Score Breakdown */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wide text-slate-600">
              Score Breakdown (calculated in code)
            </h3>
            {report.risk_rating === "uncertain" ? (
              <span className="shrink-0 whitespace-nowrap text-[12px] font-extrabold text-slate-700">
                Uncertain (no rating)
              </span>
            ) : (
              <span className="shrink-0 whitespace-nowrap text-[15px] font-extrabold text-slate-950">
                {report.risk_score}
                <span className="text-[11px] font-semibold text-slate-500"> / 100</span>
              </span>
            )}
          </div>

          <div className="space-y-1.5 text-[12px] text-slate-700">
            <div className="flex items-center justify-between">
              <span>
                Depth: <strong>{depthInfo.label}</strong> ({depthInfo.range})
              </span>
              <span className="font-bold text-slate-900">+{baseScore}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1">
                <CloudRain className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                {report.rain_unavailable
                  ? "Rain forecast (3h): unavailable"
                  : `Rain forecast (3h): ${report.rain_mm_3h ?? 0} mm`}
              </span>
              <span className="font-bold text-slate-900">
                {rainBonus > 0 ? `+${rainBonus}` : "+0"}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Nearby other devices (300m, 3h): {report.nearby_count_3h}
              </span>
              <span className="font-bold text-slate-900">
                {clusterBonus > 0 ? `+${clusterBonus}` : "+0"}
              </span>
            </div>
          </div>

          <p className="text-[10px] text-slate-500 pt-1 border-t border-slate-200">
            Bands: 0–39 Lower risk, still avoid · 40–69 Medium · 70+ High · Moving water = always High · Max 100
          </p>
        </div>

        {/* AI Reasoning & Hazards */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[12px] font-bold text-slate-800">
              Visual observations
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              Confidence: {Math.round(report.confidence * 100)}%
            </span>
          </div>
          <p className="text-[12px] leading-relaxed text-slate-700">
            {report.reasoning}
          </p>

          {report.hazards.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {report.hazards.map((hazard) => (
                <span
                  key={hazard}
                  className="rounded-full bg-orange-50 border border-orange-200 text-orange-950 px-2.5 py-0.5 text-[11px] font-semibold"
                >
                  {hazard}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Permanent Safety Footer inside Card */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 bg-slate-950 text-white border-t border-slate-800">
        <span className="text-[11px] font-bold text-amber-300">
          {SAFETY_CONSTANTS.AVOID_MESSAGE}
        </span>
        <a
          href={`tel:${SAFETY_CONSTANTS.EMERGENCY_NUMBER}`}
          className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white"
        >
          <PhoneCall className="w-3 h-3" aria-hidden="true" />
          <span>{SAFETY_CONSTANTS.EMERGENCY_NUMBER}</span>
        </a>
      </div>
    </section>
  );
}
