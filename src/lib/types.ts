export type DepthClass = "ankle" | "knee" | "waist";

export type RiskRating = "lower" | "medium" | "high" | "uncertain";

export type AiSource = "gemini" | "mock";

export interface FloodAnalysisRaw {
  is_flood: boolean;
  depth_class: DepthClass | "none";
  moving_water: boolean;
  hazards: string[];
  confidence: number; // 0..1
  reasoning: string;
}

export interface FloodAnalysisConfirmed {
  is_flood: true;
  depth_class: DepthClass;
  moving_water: boolean;
  hazards: string[];
  confidence: number;
  reasoning: string;
}

export interface RiskBreakdown {
  baseScore: number;
  depthClass: DepthClass;
  rainMm3h: number | null;
  rainBonus: number;
  rainUnavailable: boolean;
  nearbyDeviceCount3h: number;
  clusterBonus: number;
  rawTotal: number;
  score: number; // capped 0..100
  movingWaterOverride: boolean;
  lowConfidence: boolean;
  rating: RiskRating;
  label: string;
}

/** Public-facing report DTO. Never contains device_hash or ip_hash. */
export interface FloodReportPublic {
  id: string;
  lat: number;
  lng: number;
  area_label: string | null;
  image_url: string;
  depth_class: DepthClass;
  moving_water: boolean;
  hazards: string[];
  confidence: number;
  reasoning: string;
  rain_mm_3h: number | null;
  rain_unavailable: boolean;
  nearby_count_3h: number;
  risk_score: number;
  risk_rating: RiskRating;
  risk_label: string;
  moving_water_override: boolean;
  low_confidence: boolean;
  ai_source: AiSource;
  is_demo: boolean;
  created_at: string;
  expires_at: string | null; // null for Demo pins that never expire
  clear_votes_count: number;
  still_flooded_count: number;
}

/** Internal persisted record including hashed device identifier for clustering/voting. */
export interface FloodReportRecord extends FloodReportPublic {
  device_hash: string;
  image_path: string;
  cleared_at: string | null;
}

export type CreateReportResponse =
  | {
      status: "no_flood";
      is_flood: false;
      message: string;
      ai_source: AiSource;
      reasoning: string;
    }
  | {
      status: "created";
      is_flood: true;
      report: FloodReportPublic;
      breakdown: RiskBreakdown;
      ai_source: AiSource;
    };

export const RISK_LABELS: Record<RiskRating, string> = {
  lower: "Lower risk, still avoid",
  medium: "Medium",
  high: "High",
  uncertain: "Uncertain",
};

export const RISK_COLORS: Record<RiskRating, string> = {
  lower: "#CA8A04", // Amber-gold — intentionally never reassuring green
  medium: "#EA580C", // Vivid orange
  high: "#DC2626", // Urgent crimson
  uncertain: "#475569", // Slate gray
};

export const DEPTH_META: Record<DepthClass, { label: string; range: string; baseScore: number }> = {
  ankle: { label: "Ankle-deep", range: "< 15 cm", baseScore: 25 },
  knee: { label: "Knee-deep", range: "15–50 cm", baseScore: 55 },
  waist: { label: "Waist-deep", range: "> 50 cm", baseScore: 85 },
};

export const SAFETY_CONSTANTS = {
  AVOID_MESSAGE: "Avoid entering floodwater",
  EMERGENCY_NUMBER: "112",
  NO_FLOOD_MESSAGE: "No flooding detected in this photo",
  REPORT_TTL_HOURS: 6,
  CLUSTER_RADIUS_METERS: 300,
  CLUSTER_WINDOW_HOURS: 3,
  CLUSTER_MIN_OTHER_DEVICES: 2,
  RAIN_THRESHOLD_MM: 10,
  LOW_CONFIDENCE_THRESHOLD: 0.6,
  MAX_IMAGE_BYTES: 1024 * 1024, // 1 MB hard limit
  CLEAR_VOTES_REQUIRED: 2,
} as const;
