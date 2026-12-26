"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { Camera, LocateFixed, RefreshCw } from "lucide-react";
import { SafetyBar } from "@/components/SafetyBar";
import { ReportSheet } from "@/components/ReportSheet";
import { ResultCard } from "@/components/ResultCard";
import {
  RISK_COLORS,
  RISK_LABELS,
  type FloodReportPublic,
  type RiskBreakdown,
} from "@/lib/types";

const FloodMap = dynamic(() => import("@/components/FloodMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-200 text-slate-600 text-sm font-semibold">
      Loading OpenStreetMap…
    </div>
  ),
});

interface ApiMeta {
  mockAiActive: boolean;
  localFallbackActive: boolean;
  backend: "supabase" | "local";
}

export default function HomePage() {
  const [reports, setReports] = useState<FloodReportPublic[]>([]);
  const [meta, setMeta] = useState<ApiMeta>({
    mockAiActive: false,
    localFallbackActive: false,
    backend: "local",
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedReport, setSelectedReport] =
    useState<FloodReportPublic | null>(null);
  const [selectedBreakdown, setSelectedBreakdown] =
    useState<RiskBreakdown | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [pickedLocation, setPickedLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [focusCoords, setFocusCoords] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/reports", { cache: "no-store" });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(err?.error ?? `Could not load reports (${res.status}).`);
      }
      const data = (await res.json()) as {
        reports: FloodReportPublic[];
        meta: ApiMeta;
      };
      setReports(data.reports);
      if (data.meta) setMeta(data.meta);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load live flood map."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/reports", { cache: "no-store" });
        if (!res.ok) {
          const err = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(err?.error ?? `Could not load reports (${res.status}).`);
        }
        const data = (await res.json()) as {
          reports: FloodReportPublic[];
          meta: ApiMeta;
        };
        if (!active) return;
        setReports(data.reports);
        if (data.meta) setMeta(data.meta);
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : "Could not load live flood map."
        );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function handleOpenReport() {
    setSelectedReport(null);
    setSelectedBreakdown(null);
    setPickMode(false);
    setSheetOpen(true);
  }

  function handleSelectReport(report: FloodReportPublic) {
    setSheetOpen(false);
    setPickMode(false);
    setSelectedBreakdown(null);
    setSelectedReport(report);
    setFocusCoords({
      lat: report.lat,
      lng: report.lng,
      zoom: 14,
      nonce: Date.now(),
    });
  }

  function handleCreated(report: FloodReportPublic, breakdown: RiskBreakdown) {
    setReports((prev) => [report, ...prev]);
    setSheetOpen(false);
    setPickMode(false);
    setPickedLocation(null);
    setSelectedReport(report);
    setSelectedBreakdown(breakdown);
    setFocusCoords({
      lat: report.lat,
      lng: report.lng,
      zoom: 15,
      nonce: Date.now(),
    });
  }

  function handleRecenterDelhi() {
    setFocusCoords({
      lat: 28.6139,
      lng: 77.209,
      zoom: 11,
      nonce: Date.now(),
    });
  }

  return (
    <main className="h-[100dvh] w-full flex flex-col overflow-hidden bg-slate-100">
      <SafetyBar mockAiActive={meta.mockAiActive} />

      <div className="relative flex-1 min-h-0">
        <FloodMap
          reports={reports}
          selectedReportId={selectedReport?.id ?? null}
          onSelectReport={handleSelectReport}
          pickMode={pickMode}
          pickedLocation={pickedLocation}
          onPickLocation={(coords) => {
            setPickedLocation(coords);
          }}
          focusCoords={focusCoords}
        />

        {/* Subtle status/error toast at top of map */}
        {loadError && (
          <div
            role="alert"
            className="absolute top-3 inset-x-3 z-20 mx-auto max-w-md rounded-xl bg-red-600 text-white px-3 py-2 text-[12px] font-semibold shadow-lg flex items-center justify-between gap-2"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="shrink-0 rounded-lg bg-white/20 px-2 py-1 text-[11px] font-bold"
            >
              Retry
            </button>
          </div>
        )}

        {/* Right-side compact map utilities */}
        {!sheetOpen && !selectedReport && (
          <div className="absolute top-3 right-3 z-20 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void loadReports()}
              aria-label="Refresh reports"
              className="h-9 w-9 rounded-xl bg-white/95 border border-slate-300 shadow-md flex items-center justify-center text-slate-800 hover:bg-white"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={handleRecenterDelhi}
              aria-label="Center map on Delhi"
              className="h-9 w-9 rounded-xl bg-white/95 border border-slate-300 shadow-md flex items-center justify-center text-slate-800 hover:bg-white"
            >
              <LocateFixed className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Bottom thumb-zone legend + primary Report CTA */}
        {!sheetOpen && !selectedReport && (
          <div className="absolute inset-x-0 bottom-0 z-20 px-3 pb-4 pt-6 bg-gradient-to-t from-slate-900/25 via-slate-900/5 to-transparent pointer-events-none">
            <div className="mx-auto max-w-lg flex flex-col gap-2 pointer-events-auto">
              {/* Compact legend */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(["high", "medium", "lower", "uncertain"] as const).map(
                  (key) => (
                    <span
                      key={key}
                      className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/95 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow-sm whitespace-nowrap"
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: RISK_COLORS[key] }}
                        aria-hidden="true"
                      />
                      {RISK_LABELS[key]}
                    </span>
                  )
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  id="open-report-btn"
                  type="button"
                  onClick={handleOpenReport}
                  className="flex-1 rounded-2xl bg-red-600 hover:bg-red-700 active:bg-red-800 text-white py-3.5 px-4 text-[14px] font-extrabold shadow-xl flex items-center justify-center gap-2 transition-colors"
                >
                  <Camera className="w-5 h-5" aria-hidden="true" />
                  <span>Report flood photo</span>
                </button>
                <div className="shrink-0 rounded-2xl bg-white/95 border border-slate-200 px-3 py-2 text-center shadow-lg">
                  <p className="text-[15px] font-extrabold text-slate-950 leading-none">
                    {reports.length}
                  </p>
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500 mt-0.5">
                    Active
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Result card for tapped pin or newly created report */}
        {selectedReport && !sheetOpen && (
          <ResultCard
            report={selectedReport}
            breakdown={selectedBreakdown}
            onClose={() => {
              setSelectedReport(null);
              setSelectedBreakdown(null);
            }}
          />
        )}

        {/* Report submission bottom sheet */}
        <ReportSheet
          open={sheetOpen}
          mockAiActive={meta.mockAiActive}
          pickMode={pickMode}
          pickedLocation={pickedLocation}
          onTogglePickMode={setPickMode}
          onSetLocation={(coords) => {
            setPickedLocation(coords);
            setFocusCoords({ ...coords, zoom: 14, nonce: Date.now() });
          }}
          onClose={() => {
            setSheetOpen(false);
            setPickMode(false);
          }}
          onCreated={handleCreated}
        />
      </div>
    </main>
  );
}
