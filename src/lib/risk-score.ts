import {
  DEPTH_META,
  RISK_LABELS,
  SAFETY_CONSTANTS,
  type DepthClass,
  type RiskBreakdown,
  type RiskRating,
} from "./types";

export interface RiskScoreInput {
  depthClass: DepthClass;
  movingWater: boolean;
  confidence: number;
  rainMm3h: number | null;
  /** Number of OTHER active non-demo reports from DISTINCT devices within 300m in 3h. */
  nearbyDistinctOtherDevices3h: number;
}

export interface NearbyReportCandidate {
  lat: number;
  lng: number;
  device_hash: string;
  created_at: string;
  expires_at: string | null;
  cleared_at: string | null;
  is_demo: boolean;
}

const EARTH_RADIUS_METERS = 6_371_000;

/** Calculates great-circle distance in meters using the Haversine formula. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Counts how many DISTINCT other devices have active non-demo flood reports
 * within 300 m and within the last 3 hours of `nowMs`.
 *
 * Excludes:
 * - reports from the submitting device (`submitterDeviceHash`)
 * - demo/sample pins (`is_demo === true`)
 * - cleared reports (`cleared_at !== null`)
 * - expired reports (`expires_at <= nowMs`)
 * - reports older than 3 hours
 */
export function countNearbyDistinctOtherDevices(params: {
  lat: number;
  lng: number;
  submitterDeviceHash: string;
  reports: NearbyReportCandidate[];
  nowMs?: number;
  radiusMeters?: number;
  windowHours?: number;
}): number {
  const {
    lat,
    lng,
    submitterDeviceHash,
    reports,
    nowMs = Date.now(),
    radiusMeters = SAFETY_CONSTANTS.CLUSTER_RADIUS_METERS,
    windowHours = SAFETY_CONSTANTS.CLUSTER_WINDOW_HOURS,
  } = params;

  const cutoffMs = nowMs - windowHours * 60 * 60 * 1000;
  const distinctDevices = new Set<string>();

  for (const r of reports) {
    if (r.is_demo) continue;
    if (r.cleared_at !== null) continue;
    if (!r.device_hash || r.device_hash === submitterDeviceHash) continue;

    if (r.expires_at !== null) {
      const expiresMs = Date.parse(r.expires_at);
      if (Number.isNaN(expiresMs) || expiresMs <= nowMs) continue;
    }

    const createdMs = Date.parse(r.created_at);
    if (Number.isNaN(createdMs) || createdMs < cutoffMs || createdMs > nowMs + 60_000) {
      continue;
    }

    const distance = haversineMeters(lat, lng, r.lat, r.lng);
    if (distance <= radiusMeters) {
      distinctDevices.add(r.device_hash);
    }
  }

  return distinctDevices.size;
}

/**
 * Deterministic FloodLens risk scorer.
 *
 * Numeric score (capped at 100):
 * - Base: ankle 25, knee 55, waist 85
 * - +10 if forecast rain in next 3h is strictly > 10 mm
 * - +10 if 2+ other active reports from DISTINCT devices exist within 300m in 3h
 *
 * Rating priority order (IMPORTANT):
 * 1. `movingWater === true` is ALWAYS "high", EVEN IF confidence is low.
 * 2. Otherwise, `confidence < 0.6` is "uncertain" (no rating).
 * 3. Otherwise: 0-39 "Lower risk, still avoid", 40-69 "Medium", 70-100 "High".
 */
export function calculateRiskScore(input: RiskScoreInput): RiskBreakdown {
  const baseScore = DEPTH_META[input.depthClass].baseScore;
  const rainUnavailable = input.rainMm3h === null || !Number.isFinite(input.rainMm3h);
  const rainBonus =
    !rainUnavailable && input.rainMm3h! > SAFETY_CONSTANTS.RAIN_THRESHOLD_MM ? 10 : 0;
  const clusterBonus =
    input.nearbyDistinctOtherDevices3h >= SAFETY_CONSTANTS.CLUSTER_MIN_OTHER_DEVICES
      ? 10
      : 0;

  const rawTotal = baseScore + rainBonus + clusterBonus;
  const score = Math.min(100, Math.max(0, rawTotal));
  const lowConfidence = input.confidence < SAFETY_CONSTANTS.LOW_CONFIDENCE_THRESHOLD;
  const movingWaterOverride = input.movingWater;

  let rating: RiskRating;
  if (movingWaterOverride) {
    // Safety rule: moving water is ALWAYS High, even when confidence is low.
    rating = "high";
  } else if (lowConfidence) {
    rating = "uncertain";
  } else if (score >= 70) {
    rating = "high";
  } else if (score >= 40) {
    rating = "medium";
  } else {
    rating = "lower";
  }

  return {
    baseScore,
    depthClass: input.depthClass,
    rainMm3h: rainUnavailable ? null : Math.round(input.rainMm3h! * 10) / 10,
    rainBonus,
    rainUnavailable,
    nearbyDeviceCount3h: input.nearbyDistinctOtherDevices3h,
    clusterBonus,
    rawTotal,
    score,
    movingWaterOverride,
    lowConfidence,
    rating,
    label: RISK_LABELS[rating],
  };
}
