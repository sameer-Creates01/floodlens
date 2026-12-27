"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Navigation,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  compressImageAndStripExif,
  formatBytes,
  type CompressedImage,
} from "@/lib/compress-image";
import {
  SAFETY_CONSTANTS,
  type CreateReportResponse,
  type FloodReportPublic,
  type RiskBreakdown,
} from "@/lib/types";

interface ReportSheetProps {
  open: boolean;
  mockAiActive: boolean;
  pickMode: boolean;
  pickedLocation: { lat: number; lng: number } | null;
  onTogglePickMode: (enabled: boolean) => void;
  onSetLocation: (coords: { lat: number; lng: number }) => void;
  onClose: () => void;
  onCreated: (report: FloodReportPublic, breakdown: RiskBreakdown) => void;
}

export function ReportSheet({
  open,
  mockAiActive,
  pickMode,
  pickedLocation,
  onTogglePickMode,
  onSetLocation,
  onClose,
  onCreated,
}: ReportSheetProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [compressed, setCompressed] = useState<CompressedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [areaLabel, setAreaLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noFloodResult, setNoFloodResult] = useState<{
    message: string;
    reasoning: string;
    aiSource: string;
  } | null>(null);

  if (!open) return null;

  // Compact floating banner when user is tapping the map to place their pin
  if (pickMode) {
    return (
      <div
        id="map-pick-banner"
        className="fixed inset-x-3 bottom-4 z-40 mx-auto max-w-lg rounded-2xl bg-slate-950 text-white p-3 shadow-2xl border border-slate-700 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-5 h-5 shrink-0 text-sky-400" aria-hidden="true" />
          <div className="leading-tight">
            <p className="text-[13px] font-bold">Tap the map to set flood location</p>
            <p className="text-[11px] text-slate-300">
              {pickedLocation
                ? `Selected: ${pickedLocation.lat.toFixed(4)}, ${pickedLocation.lng.toFixed(4)}`
                : "No GPS needed — tap any street or underpass"}
            </p>
          </div>
        </div>
        <button
          id="done-pick-location-btn"
          type="button"
          onClick={() => onTogglePickMode(false)}
          className="shrink-0 rounded-xl bg-sky-500 hover:bg-sky-400 px-3 py-2 text-[12px] font-extrabold text-slate-950"
        >
          {pickedLocation ? "Use pin" : "Back"}
        </button>
      </div>
    );
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset so re-selecting the same photo triggers onChange on mobile browsers.
    e.target.value = "";
    if (!file) return;
    setErrorMsg(null);
    setNoFloodResult(null);
    setCompressing(true);

    try {
      const result = await compressImageAndStripExif(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setCompressed(result);
      setPreviewUrl(URL.createObjectURL(result.file));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not compress the selected photo."
      );
      setCompressed(null);
      setPreviewUrl(null);
    } finally {
      setCompressing(false);
    }
  }

  function handleUseGps() {
    setErrorMsg(null);
    setGpsMessage(null);

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsMessage(
        "GPS is not available on this device. Tap 'Pick on map' instead."
      );
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const coords = {
          lat: Math.round(pos.coords.latitude * 1_000_000) / 1_000_000,
          lng: Math.round(pos.coords.longitude * 1_000_000) / 1_000_000,
        };
        onSetLocation(coords);
        setGpsMessage(
          `GPS locked (±${Math.round(pos.coords.accuracy)} m accuracy)`
        );
      },
      (geoErr) => {
        setGpsLoading(false);
        const reason =
          geoErr.code === geoErr.PERMISSION_DENIED
            ? "Location permission denied. Tap 'Pick on map' to place the pin manually."
            : geoErr.code === geoErr.TIMEOUT
              ? "GPS timed out. Tap 'Pick on map' or retry outdoors."
              : "Could not read GPS signal. Tap 'Pick on map' to place the pin manually.";
        setGpsMessage(reason);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNoFloodResult(null);

    if (!compressed) {
      setErrorMsg("Take or upload a street photo first.");
      return;
    }
    if (!pickedLocation) {
      setErrorMsg("Set location using GPS or tap 'Pick on map'.");
      return;
    }

    setSubmitting(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 58_000);

    try {
      const formData = new FormData();
      formData.append("photo", compressed.file);
      formData.append("lat", String(pickedLocation.lat));
      formData.append("lng", String(pickedLocation.lng));
      if (areaLabel.trim()) {
        formData.append("area_label", areaLabel.trim());
      }

      const res = await fetch("/api/reports", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      const body = (await res.json().catch(() => null)) as
        | CreateReportResponse
        | { error?: string }
        | null;

      if (!res.ok) {
        const msg =
          body && "error" in body && body.error
            ? body.error
            : `Upload failed (${res.status}). Please check your connection and retry.`;
        setErrorMsg(msg);
        return;
      }

      if (!body || !("status" in body)) {
        setErrorMsg("Unexpected server response. Please try again.");
        return;
      }

      if (body.status === "no_flood") {
        setNoFloodResult({
          message: body.message,
          reasoning: body.reasoning,
          aiSource: body.ai_source,
        });
        return;
      }

      // Reset draft and show result card for created pin
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setCompressed(null);
      setPreviewUrl(null);
      setAreaLabel("");
      setGpsMessage(null);
      onCreated(body.report, body.breakdown);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setErrorMsg(
          "This is taking too long. Check the map before retrying, in case the report was saved."
        );
      } else {
        setErrorMsg(
          "Could not reach FloodLens server. Check your internet connection and retry."
        );
      }
    } finally {
      clearTimeout(timer);
      setSubmitting(false);
    }
  }

  return (
    <section
      id="report-sheet"
      role="dialog"
      aria-label="Submit a flood photo report"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg rounded-t-2xl bg-white shadow-[0_-8px_32px_rgba(15,23,42,0.28)] border-t border-slate-200 max-h-[86dvh] flex flex-col"
    >
      <div className="flex items-center justify-center pt-2 pb-1 shrink-0">
        <div className="h-1 w-10 rounded-full bg-slate-300" />
      </div>

      <div className="flex items-center justify-between gap-2 px-4 pb-2 shrink-0 border-b border-slate-100">
        <div>
          <h2 className="text-[16px] font-extrabold text-slate-950">
            Report street flooding
          </h2>
          <p className="text-[11px] text-slate-500">
            Photo is compressed &lt;1 MB with EXIF stripped before upload
          </p>
        </div>
        <button
          id="close-report-sheet"
          type="button"
          onClick={onClose}
          aria-label="Close report form"
          className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="overflow-y-auto px-4 py-3 space-y-3 floodlens-sheet-scroll"
      >
        {mockAiActive && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 text-[11px] text-amber-950 leading-snug">
            <strong className="uppercase tracking-wide">Mock AI active (local dev only)</strong>
            {" — "}
            Disabled in production. Connect <code className="font-mono">GEMINI_API_KEY</code> to enable real Gemini vision analysis.
            Tip: filenames with <code className="font-mono">dry</code>,{" "}
            <code className="font-mono">moving</code>, <code className="font-mono">lowconf</code>, or{" "}
            <code className="font-mono">waist</code> test each path.
          </div>
        )}

        {/* Step 1: Photo */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold text-slate-800">
              1. Street photo
            </span>
            {compressed && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-700 bg-slate-100 rounded-full px-2 py-0.5">
                <ShieldCheck className="w-3 h-3 text-slate-700" aria-hidden="true" />
                {formatBytes(compressed.originalBytes)} → {formatBytes(compressed.compressedBytes)} · EXIF stripped
              </span>
            )}
          </div>

          <input
            ref={cameraInputRef}
            id="camera-photo-input"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="sr-only"
          />
          <input
            ref={galleryInputRef}
            id="gallery-photo-input"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            onChange={handleFileChange}
            className="sr-only"
          />

          {previewUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-[16/9] bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Compressed street photo preview"
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                <button
                  id="retake-photo-btn"
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={compressing}
                  className="rounded-lg bg-slate-950/85 hover:bg-slate-950 text-white px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retake</span>
                </button>
                <button
                  id="change-gallery-btn"
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={compressing}
                  className="rounded-lg bg-white/95 hover:bg-white text-slate-900 border border-slate-300 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Gallery</span>
                </button>
              </div>
            </div>
          ) : compressing ? (
            <div className="w-full rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 flex flex-col items-center justify-center gap-1.5 text-slate-700">
              <Loader2 className="w-6 h-6 animate-spin text-slate-700" />
              <span className="text-[12px] font-bold">
                Compressing &amp; stripping EXIF…
              </span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="take-photo-btn"
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="rounded-xl border-2 border-slate-900 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 px-3 py-4 flex flex-col items-center justify-center gap-1.5 text-white transition-colors"
                >
                  <Camera className="w-6 h-6" aria-hidden="true" />
                  <span className="text-[12px] font-extrabold leading-tight text-center">
                    Take photo
                  </span>
                </button>

                <button
                  id="choose-gallery-btn"
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 px-3 py-4 flex flex-col items-center justify-center gap-1.5 text-slate-900 transition-colors"
                >
                  <ImageIcon className="w-6 h-6 text-slate-700" aria-hidden="true" />
                  <span className="text-[12px] font-extrabold leading-tight text-center">
                    Choose from gallery
                  </span>
                </button>
              </div>
              <p className="text-center text-[10px] text-slate-500">
                JPEG, PNG or WebP · compressed under 1 MB with EXIF stripped
              </p>
            </div>
          )}
        </div>

        {/* Step 2: Location */}
        <div className="space-y-2">
          <span className="text-[12px] font-bold text-slate-800 block">
            2. Location
          </span>

          <div className="grid grid-cols-2 gap-2">
            <button
              id="use-gps-btn"
              type="button"
              onClick={handleUseGps}
              disabled={gpsLoading}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-2.5 text-[12px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {gpsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Navigation className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Use GPS</span>
            </button>

            <button
              id="pick-map-btn"
              type="button"
              onClick={() => onTogglePickMode(true)}
              className="rounded-xl bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 px-3 py-2.5 text-[12px] font-bold flex items-center justify-center gap-1.5"
            >
              <MapPin className="w-4 h-4 text-red-600" aria-hidden="true" />
              <span>Pick on map</span>
            </button>
          </div>

          {pickedLocation && (
            <p className="text-[11px] font-semibold text-slate-700 flex items-center gap-1 bg-slate-100 rounded-lg px-2.5 py-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-slate-900" aria-hidden="true" />
              <span>
                Pinned: {pickedLocation.lat.toFixed(4)}, {pickedLocation.lng.toFixed(4)}
              </span>
            </p>
          )}

          {gpsMessage && (
            <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {gpsMessage}
            </p>
          )}

          <input
            id="area-label-input"
            type="text"
            value={areaLabel}
            onChange={(e) => setAreaLabel(e.target.value)}
            placeholder="Optional landmark (e.g. near Minto Road underpass)"
            maxLength={120}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[12px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        {/* Non-flood outcome */}
        {noFloodResult && (
          <div
            id="no-flood-notice"
            className="rounded-xl bg-slate-100 border-2 border-slate-400 p-3 space-y-1.5 text-slate-900"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-extrabold">
                {SAFETY_CONSTANTS.NO_FLOOD_MESSAGE}
              </p>
              {noFloodResult.aiSource === "mock" && (
                <span className="rounded bg-amber-100 border border-amber-300 text-amber-900 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                  Mock AI
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-700 leading-snug">
              {noFloodResult.reasoning}
            </p>
            <p className="text-[11px] font-semibold text-slate-600">
              No pin, score, or photo was saved. Still {SAFETY_CONSTANTS.AVOID_MESSAGE.toLowerCase()}.
            </p>
          </div>
        )}

        {/* Validation / API / Network errors */}
        {errorMsg && (
          <div
            id="report-error-banner"
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 p-2.5 flex items-start gap-2 text-red-900 text-[12px]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          id="submit-report-btn"
          type="submit"
          disabled={submitting || compressing}
          className="w-full rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:bg-slate-400 text-white py-3 px-4 text-[14px] font-extrabold shadow-sm flex items-center justify-center gap-2 transition-colors"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing photo &amp; rain forecast…</span>
            </>
          ) : (
            <span>Analyze &amp; pin flood report</span>
          )}
        </button>

        <p className="text-center text-[10px] text-slate-500 pb-1">
          {SAFETY_CONSTANTS.AVOID_MESSAGE} · Emergency:{" "}
          <a href="tel:112" className="font-bold text-red-700 underline">
            112
          </a>
        </p>
      </form>
    </section>
  );
}
