import fs from "node:fs/promises";
import path from "node:path";
import { buildDemoReports } from "../demo-data";
import type { FloodReportRecord } from "../types";
import type { CreateReportInput, RateLimitDecision, ReportRepository } from "./types";

const DATA_DIR = path.join(process.cwd(), ".data");
const REPORTS_FILE = path.join(DATA_DIR, "reports.json");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

interface RateEntry {
  windowStartMs: number;
  count: number;
}

const memoryRateLimits = new Map<string, RateEntry>();

async function ensureDirs(): Promise<void> {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

async function readUserReports(): Promise<FloodReportRecord[]> {
  try {
    const raw = await fs.readFile(REPORTS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FloodReportRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeUserReports(reports: FloodReportRecord[]): Promise<void> {
  await ensureDirs();
  await fs.writeFile(REPORTS_FILE, JSON.stringify(reports, null, 2), "utf-8");
}

function isActive(report: FloodReportRecord, nowMs: number): boolean {
  if (report.cleared_at !== null) return false;
  if (report.is_demo || report.expires_at === null) return true;
  const expiresMs = Date.parse(report.expires_at);
  return !Number.isNaN(expiresMs) && expiresMs > nowMs;
}

function mimeFromExt(filename: string): string {
  if (filename.endsWith(".png")) return "image/png";
  if (filename.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

export class LocalReportRepository implements ReportRepository {
  readonly backend = "local" as const;

  async listActiveReports(nowMs = Date.now()): Promise<FloodReportRecord[]> {
    const demo = buildDemoReports(nowMs);
    const userReports = await readUserReports();
    const active = [...userReports.filter((r) => isActive(r, nowMs)), ...demo];
    return active.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  async createReport(input: CreateReportInput): Promise<FloodReportRecord> {
    await ensureDirs();
    const filename = `${input.id}.${input.image_ext}`;
    const fullPath = path.join(UPLOADS_DIR, filename);
    await fs.writeFile(fullPath, input.image_bytes);

    const record: FloodReportRecord = {
      id: input.id,
      lat: input.lat,
      lng: input.lng,
      area_label: input.area_label,
      image_url: `/api/uploads/${filename}`,
      image_path: filename,
      depth_class: input.depth_class,
      moving_water: input.moving_water,
      hazards: input.hazards,
      confidence: input.confidence,
      reasoning: input.reasoning,
      rain_mm_3h: input.rain_mm_3h,
      rain_unavailable: input.rain_unavailable,
      nearby_count_3h: input.nearby_count_3h,
      risk_score: input.risk_score,
      risk_rating: input.risk_rating,
      risk_label: input.risk_label,
      moving_water_override: input.moving_water_override,
      low_confidence: input.low_confidence,
      ai_source: input.ai_source,
      is_demo: false,
      created_at: input.created_at,
      expires_at: input.expires_at,
      cleared_at: null,
      clear_votes_count: 0,
      still_flooded_count: 0,
      device_hash: input.device_hash,
    };

    const existing = await readUserReports();
    existing.unshift(record);
    await writeUserReports(existing);
    return record;
  }

  async checkRateLimit(params: {
    keyHash: string;
    action: "upload" | "vote";
    limit: number;
    windowSeconds: number;
    nowMs?: number;
  }): Promise<RateLimitDecision> {
    const nowMs = params.nowMs ?? Date.now();
    const windowMs = params.windowSeconds * 1000;
    const mapKey = `${params.action}:${params.keyHash}`;
    const current = memoryRateLimits.get(mapKey);

    if (!current || nowMs - current.windowStartMs >= windowMs) {
      memoryRateLimits.set(mapKey, { windowStartMs: nowMs, count: 1 });
      return {
        allowed: true,
        retryAfterSeconds: 0,
        remaining: Math.max(0, params.limit - 1),
      };
    }

    if (current.count >= params.limit) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((current.windowStartMs + windowMs - nowMs) / 1000)
      );
      return { allowed: false, retryAfterSeconds, remaining: 0 };
    }

    current.count += 1;
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, params.limit - current.count),
    };
  }

  async readLocalImage(
    filename: string
  ): Promise<{ bytes: Uint8Array; mime: string } | null> {
    // Strictly prevent path traversal.
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(filename)) {
      return null;
    }
    try {
      const bytes = await fs.readFile(path.join(UPLOADS_DIR, filename));
      return { bytes, mime: mimeFromExt(filename) };
    } catch {
      return null;
    }
  }
}
