import { calculateRiskScore } from "./risk-score";
import type { DepthClass, FloodReportRecord } from "./types";

interface DemoSeedSpec {
  id: string;
  lat: number;
  lng: number;
  area_label: string;
  depth_class: DepthClass;
  moving_water: boolean;
  hazards: string[];
  confidence: number;
  reasoning: string;
  rain_mm_3h: number;
  nearby_count_3h: number;
  image_url: string;
  minutes_ago: number;
}

/**
 * Delhi sample/demo pins for hackathon judging (runs through Jan 2).
 * All Demo pins:
 * - are clearly labelled "Demo" and described as sample data
 * - have `is_demo: true`
 * - have `expires_at: null` so they NEVER expire
 * - are excluded from real-device cluster bonuses
 */
const DELHI_DEMO_SPECS: DemoSeedSpec[] = [
  {
    id: "demo-delhi-minto-road",
    lat: 28.6318,
    lng: 77.2249,
    area_label: "Minto Road underpass, Central Delhi",
    depth_class: "waist",
    moving_water: true,
    hazards: ["deep underpass waterlogging", "stalled vehicles", "strong flow"],
    confidence: 0.91,
    reasoning:
      "Sample data for judging: Minto Road underpass shown with waist-deep flowing water reaching vehicle roofs. Moving water triggers High risk.",
    rain_mm_3h: 14.2,
    nearby_count_3h: 2,
    image_url: "/demo/minto-road.png",
    minutes_ago: 22,
  },
  {
    id: "demo-delhi-pul-prahladpur",
    lat: 28.4979,
    lng: 77.2916,
    area_label: "Pul Prahladpur underpass, South Delhi",
    depth_class: "knee",
    moving_water: true,
    hazards: ["moving water near dip", "hidden kerb", "traffic congestion"],
    confidence: 0.85,
    reasoning:
      "Sample data for judging: Pul Prahladpur underpass with knee-deep water showing visible ripples and current. Escalated to High due to moving water.",
    rain_mm_3h: 11.8,
    nearby_count_3h: 1,
    image_url: "/demo/pul-prahladpur.png",
    minutes_ago: 48,
  },
  {
    id: "demo-delhi-ito-junction",
    lat: 28.6289,
    lng: 77.241,
    area_label: "ITO Junction, Central Delhi",
    depth_class: "knee",
    moving_water: false,
    hazards: ["submerged divider", "two-wheeler hazard", "open drain risk"],
    confidence: 0.82,
    reasoning:
      "Sample data for judging: Standing knee-deep water covering road lanes past wheel hubs during heavy monsoon rain.",
    rain_mm_3h: 12.4,
    nearby_count_3h: 0,
    image_url: "/demo/ito-junction.png",
    minutes_ago: 75,
  },
  {
    id: "demo-delhi-dhaula-kuan",
    lat: 28.5919,
    lng: 77.1616,
    area_label: "Dhaula Kuan underpass, New Delhi",
    depth_class: "ankle",
    moving_water: false,
    hazards: ["slippery road edge", "hidden potholes"],
    confidence: 0.79,
    reasoning:
      "Sample data for judging: Shallow ankle-deep waterlogging near curb lanes. Still avoid walking or riding through floodwater.",
    rain_mm_3h: 4.5,
    nearby_count_3h: 0,
    image_url: "/demo/dhaula-kuan.png",
    minutes_ago: 95,
  },
  {
    id: "demo-delhi-zakhira",
    lat: 28.6687,
    lng: 77.167,
    area_label: "Zakhira underpass, West Delhi",
    depth_class: "knee",
    moving_water: false,
    hazards: ["low visibility", "possible submerged debris"],
    confidence: 0.44,
    reasoning:
      "Sample data for judging: Dark/blurry night photo makes exact depth ambiguous, so confidence is low and status is Uncertain.",
    rain_mm_3h: 6.0,
    nearby_count_3h: 0,
    image_url: "/demo/zakhira.png",
    minutes_ago: 120,
  },
];

export const DELHI_MAP_CENTER: [number, number] = [28.6139, 77.209];

export function buildDemoReports(nowMs = Date.now()): FloodReportRecord[] {
  return DELHI_DEMO_SPECS.map((spec, idx) => {
    const breakdown = calculateRiskScore({
      depthClass: spec.depth_class,
      movingWater: spec.moving_water,
      confidence: spec.confidence,
      rainMm3h: spec.rain_mm_3h,
      nearbyDistinctOtherDevices3h: spec.nearby_count_3h,
    });

    const createdAt = new Date(nowMs - spec.minutes_ago * 60_000).toISOString();

    return {
      id: spec.id,
      lat: spec.lat,
      lng: spec.lng,
      area_label: spec.area_label,
      image_url: spec.image_url,
      image_path: spec.image_url,
      depth_class: spec.depth_class,
      moving_water: spec.moving_water,
      hazards: spec.hazards,
      confidence: spec.confidence,
      reasoning: spec.reasoning,
      rain_mm_3h: breakdown.rainMm3h,
      rain_unavailable: breakdown.rainUnavailable,
      nearby_count_3h: spec.nearby_count_3h,
      risk_score: breakdown.score,
      risk_rating: breakdown.rating,
      risk_label: breakdown.label,
      moving_water_override: breakdown.movingWaterOverride,
      low_confidence: breakdown.lowConfidence,
      ai_source: "mock",
      is_demo: true,
      created_at: createdAt,
      expires_at: null, // Demo pins NEVER expire (judging runs until Jan 2)
      cleared_at: null,
      clear_votes_count: 0,
      still_flooded_count: 0,
      device_hash: `demo-device-${idx + 1}`,
    };
  });
}
