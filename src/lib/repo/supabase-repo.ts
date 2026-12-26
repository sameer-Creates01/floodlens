import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { FloodReportRecord } from "../types";
import type { CreateReportInput, RateLimitDecision, ReportRepository } from "./types";

interface DbReportRow {
  id: string;
  lat: number;
  lng: number;
  area_label: string | null;
  image_path: string;
  image_url: string;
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
  is_demo: boolean;
  device_hash: string;
  created_at: string;
  expires_at: string | null;
  cleared_at: string | null;
  clear_votes_count: number;
  still_flooded_count: number;
}

function mapRow(row: DbReportRow): FloodReportRecord {
  return {
    ...row,
    hazards: Array.isArray(row.hazards) ? row.hazards : [],
  };
}

export class SupabaseReportRepository implements ReportRepository {
  readonly backend = "supabase" as const;
  private readonly client: SupabaseClient;
  private readonly bucket: string;

  constructor(url: string, serviceRoleKey: string, bucket = "flood-photos") {
    this.bucket = bucket;
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async listActiveReports(nowMs = Date.now()): Promise<FloodReportRecord[]> {
    const nowIso = new Date(nowMs).toISOString();
    const { data, error } = await this.client
      .from("reports")
      .select("*")
      .is("cleared_at", null)
      .or(`is_demo.eq.true,expires_at.is.null,expires_at.gt.${nowIso}`)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      throw new Error(`Supabase listActiveReports failed: ${error.message}`);
    }
    return (data as DbReportRow[]).map(mapRow);
  }

  async createReport(input: CreateReportInput): Promise<FloodReportRecord> {
    const imagePath = `reports/${input.id}.${input.image_ext}`;
    const { error: uploadError } = await this.client.storage
      .from(this.bucket)
      .upload(imagePath, input.image_bytes, {
        contentType: input.image_mime,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`Supabase Storage upload failed: ${uploadError.message}`);
    }

    const { data: pub } = this.client.storage.from(this.bucket).getPublicUrl(imagePath);

    const insertRow = {
      id: input.id,
      lat: input.lat,
      lng: input.lng,
      area_label: input.area_label,
      image_path: imagePath,
      image_url: pub.publicUrl,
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
      device_hash: input.device_hash,
      created_at: input.created_at,
      expires_at: input.expires_at,
      cleared_at: null,
      clear_votes_count: 0,
      still_flooded_count: 0,
    };

    const { data, error } = await this.client
      .from("reports")
      .insert(insertRow)
      .select("*")
      .single();

    if (error) {
      // Best-effort cleanup of orphaned image.
      await this.client.storage.from(this.bucket).remove([imagePath]);
      throw new Error(`Supabase insert failed: ${error.message}`);
    }

    return mapRow(data as DbReportRow);
  }

  async checkRateLimit(params: {
    keyHash: string;
    action: "upload" | "vote";
    limit: number;
    windowSeconds: number;
  }): Promise<RateLimitDecision> {
    const { data, error } = await this.client.rpc("check_and_increment_rate_limit", {
      p_key_hash: params.keyHash,
      p_action: params.action,
      p_limit: params.limit,
      p_window_seconds: params.windowSeconds,
    });

    if (error || !Array.isArray(data) || data.length === 0) {
      throw new Error(
        `Supabase rate limit check failed: ${error?.message ?? "no row returned"}`
      );
    }

    const row = data[0] as {
      allowed: boolean;
      retry_after_seconds: number;
      remaining: number;
    };
    return {
      allowed: row.allowed,
      retryAfterSeconds: row.retry_after_seconds,
      remaining: row.remaining,
    };
  }
}
