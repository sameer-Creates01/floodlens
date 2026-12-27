import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  attachDeviceCookie,
  resolveDeviceIdentity,
} from "@/lib/device-id";
import {
  AiServiceConfigError,
  analyzeFloodPhoto,
  isMockAiActive,
} from "@/lib/gemini";
import { validateUploadedImage } from "@/lib/image-validation";
import { fetchRainForecast3h } from "@/lib/open-meteo";
import {
  getRepository,
  isLocalFallbackActive,
  RepoConfigError,
} from "@/lib/repo";
import { toPublicReport } from "@/lib/repo/types";
import {
  calculateRiskScore,
  countNearbyDistinctOtherDevices,
} from "@/lib/risk-score";
import {
  SAFETY_CONSTANTS,
  type CreateReportResponse,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UPLOAD_RATE_LIMIT = 6;
const UPLOAD_WINDOW_SECONDS = 600; // 10 minutes

function parseCoord(raw: FormDataEntryValue | null, min: number, max: number): number | null {
  if (typeof raw !== "string") return null;
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return Math.round(num * 1_000_000) / 1_000_000;
}

export async function GET(request: NextRequest) {
  const identity = resolveDeviceIdentity(request);
  try {
    const repo = getRepository();
    const records = await repo.listActiveReports();
    const reports = records.map(toPublicReport);

    const res = NextResponse.json({
      reports,
      meta: {
        mockAiActive: isMockAiActive(),
        localFallbackActive: isLocalFallbackActive(),
        backend: repo.backend,
      },
    });
    attachDeviceCookie(res, identity);
    return res;
  } catch (err) {
    if (err instanceof RepoConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message =
      err instanceof Error ? err.message : "Failed to load flood reports.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const identity = resolveDeviceIdentity(request);

  try {
    const repo = getRepository();

    // Rate-limit uploads per hashed IP + device to prevent abuse and free-tier exhaustion.
    const rateKey = `${identity.ipHash}:${identity.deviceHash}`;
    const limitCheck = await repo.checkRateLimit({
      keyHash: rateKey,
      action: "upload",
      limit: UPLOAD_RATE_LIMIT,
      windowSeconds: UPLOAD_WINDOW_SECONDS,
    });

    if (!limitCheck.allowed) {
      const res = NextResponse.json(
        {
          error: `Upload limit reached. Please wait ${limitCheck.retryAfterSeconds}s before submitting another report.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limitCheck.retryAfterSeconds) },
        }
      );
      attachDeviceCookie(res, identity);
      return res;
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Expected multipart form data with a photo and location." },
        { status: 400 }
      );
    }

    const file = formData.get("photo");
    const lat = parseCoord(formData.get("lat"), -90, 90);
    const lng = parseCoord(formData.get("lng"), -180, 180);
    const areaLabelRaw = formData.get("area_label");
    const areaLabel =
      typeof areaLabelRaw === "string" && areaLabelRaw.trim().length > 0
        ? areaLabelRaw.trim().slice(0, 120)
        : null;

    if (lat === null || lng === null) {
      return NextResponse.json(
        { error: "Valid GPS coordinates or a tapped map location are required." },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a street photo before submitting." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const validation = validateUploadedImage({
      bytes,
      declaredMime: file.type,
    });

    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: validation.status }
      );
    }

    // 1. Analyze photo with Gemini (or dev-only Mock AI). Strict Zod + 1 retry.
    const { analysis, aiSource } = await analyzeFloodPhoto({
      bytes,
      mime: validation.mime,
      filename: file.name || "report.jpg",
    });

    // 2. If no flood detected, create NO pin, NO DB row, NO stored image, NO score.
    if (!analysis.is_flood || analysis.depth_class === "none") {
      const payload: CreateReportResponse = {
        status: "no_flood",
        is_flood: false,
        message: SAFETY_CONSTANTS.NO_FLOOD_MESSAGE,
        ai_source: aiSource,
        reasoning: analysis.reasoning,
      };
      const res = NextResponse.json(payload, { status: 200 });
      attachDeviceCookie(res, identity);
      return res;
    }

    // 3. Fetch Open-Meteo rain forecast + active reports in parallel.
    const nowMs = Date.now();
    const [rain, activeReports] = await Promise.all([
      fetchRainForecast3h(lat, lng, { nowMs }),
      repo.listActiveReports(nowMs),
    ]);

    // 4. Count 2+ other active non-demo reports from DISTINCT devices within 300m / 3h.
    const nearbyDistinctOtherDevices3h = countNearbyDistinctOtherDevices({
      lat,
      lng,
      submitterDeviceHash: identity.deviceHash,
      reports: activeReports,
      nowMs,
    });

    // 5. Deterministic risk score in code (NEVER from AI).
    const breakdown = calculateRiskScore({
      depthClass: analysis.depth_class,
      movingWater: analysis.moving_water,
      confidence: analysis.confidence,
      rainMm3h: rain.rainMm3h,
      nearbyDistinctOtherDevices3h,
    });

    const id = crypto.randomUUID();
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(
      nowMs + SAFETY_CONSTANTS.REPORT_TTL_HOURS * 3_600_000
    ).toISOString();

    const record = await repo.createReport({
      id,
      lat,
      lng,
      area_label: areaLabel,
      image_bytes: bytes,
      image_mime: validation.mime,
      image_ext: validation.ext,
      depth_class: analysis.depth_class,
      moving_water: analysis.moving_water,
      hazards: analysis.hazards,
      confidence: Math.round(analysis.confidence * 100) / 100,
      reasoning: analysis.reasoning,
      rain_mm_3h: breakdown.rainMm3h,
      rain_unavailable: breakdown.rainUnavailable,
      nearby_count_3h: nearbyDistinctOtherDevices3h,
      risk_score: breakdown.score,
      risk_rating: breakdown.rating,
      risk_label: breakdown.label,
      moving_water_override: breakdown.movingWaterOverride,
      low_confidence: breakdown.lowConfidence,
      ai_source: aiSource,
      device_hash: identity.deviceHash,
      created_at: createdAt,
      expires_at: expiresAt,
    });

    const payload: CreateReportResponse = {
      status: "created",
      is_flood: true,
      report: toPublicReport(record),
      breakdown,
      ai_source: aiSource,
    };

    const res = NextResponse.json(payload, { status: 201 });
    attachDeviceCookie(res, identity);
    return res;
  } catch (err) {
    if (err instanceof AiServiceConfigError || err instanceof RepoConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message =
      err instanceof Error ? err.message : "Could not analyze photo right now.";
    const isAiFailure = /AI output|AI response|Gemini/i.test(message);
    return NextResponse.json(
      {
        error: isAiFailure
          ? "The AI could not analyze this photo right now. No pin was created. Please try again in a moment."
          : message,
      },
      { status: isAiFailure ? 502 : 500 }
    );
  }
}
