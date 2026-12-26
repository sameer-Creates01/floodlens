import type { FloodReportPublic, FloodReportRecord } from "../types";

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

export interface CreateReportInput {
  id: string;
  lat: number;
  lng: number;
  area_label: string | null;
  image_bytes: Uint8Array;
  image_mime: string;
  image_ext: "jpg" | "png" | "webp";
  depth_class: FloodReportRecord["depth_class"];
  moving_water: boolean;
  hazards: string[];
  confidence: number;
  reasoning: string;
  rain_mm_3h: number | null;
  rain_unavailable: boolean;
  nearby_count_3h: number;
  risk_score: number;
  risk_rating: FloodReportRecord["risk_rating"];
  risk_label: string;
  moving_water_override: boolean;
  low_confidence: boolean;
  ai_source: FloodReportRecord["ai_source"];
  device_hash: string;
  created_at: string;
  expires_at: string;
}

export interface ReportRepository {
  readonly backend: "supabase" | "local";
  listActiveReports(nowMs?: number): Promise<FloodReportRecord[]>;
  createReport(input: CreateReportInput): Promise<FloodReportRecord>;
  checkRateLimit(params: {
    keyHash: string;
    action: "upload" | "vote";
    limit: number;
    windowSeconds: number;
    nowMs?: number;
  }): Promise<RateLimitDecision>;
  readLocalImage?(filename: string): Promise<{ bytes: Uint8Array; mime: string } | null>;
}

/** Strips internal fields (device_hash, cleared_at, image_path) before returning to any client. */
export function toPublicReport(record: FloodReportRecord): FloodReportPublic {
  return {
    id: record.id,
    lat: record.lat,
    lng: record.lng,
    area_label: record.area_label,
    image_url: record.image_url,
    depth_class: record.depth_class,
    moving_water: record.moving_water,
    hazards: record.hazards,
    confidence: record.confidence,
    reasoning: record.reasoning,
    rain_mm_3h: record.rain_mm_3h,
    rain_unavailable: record.rain_unavailable,
    nearby_count_3h: record.nearby_count_3h,
    risk_score: record.risk_score,
    risk_rating: record.risk_rating,
    risk_label: record.risk_label,
    moving_water_override: record.moving_water_override,
    low_confidence: record.low_confidence,
    ai_source: record.ai_source,
    is_demo: record.is_demo,
    created_at: record.created_at,
    expires_at: record.expires_at,
    clear_votes_count: record.clear_votes_count,
    still_flooded_count: record.still_flooded_count,
  };
}
