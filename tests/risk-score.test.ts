import { describe, expect, it } from "vitest";
import {
  calculateRiskScore,
  countNearbyDistinctOtherDevices,
  haversineMeters,
} from "@/lib/risk-score";

describe("calculateRiskScore", () => {
  it("computes base scores for ankle (25), knee (55), and waist (85)", () => {
    expect(
      calculateRiskScore({
        depthClass: "ankle",
        movingWater: false,
        confidence: 0.9,
        rainMm3h: 0,
        nearbyDistinctOtherDevices3h: 0,
      })
    ).toMatchObject({
      baseScore: 25,
      score: 25,
      rating: "lower",
      label: "Lower risk, still avoid",
    });

    expect(
      calculateRiskScore({
        depthClass: "knee",
        movingWater: false,
        confidence: 0.9,
        rainMm3h: 0,
        nearbyDistinctOtherDevices3h: 0,
      })
    ).toMatchObject({
      baseScore: 55,
      score: 55,
      rating: "medium",
      label: "Medium",
    });

    expect(
      calculateRiskScore({
        depthClass: "waist",
        movingWater: false,
        confidence: 0.9,
        rainMm3h: 0,
        nearbyDistinctOtherDevices3h: 0,
      })
    ).toMatchObject({
      baseScore: 85,
      score: 85,
      rating: "high",
      label: "High",
    });
  });

  it("adds +10 rain bonus only when forecast rain is strictly over 10 mm in 3h", () => {
    const exact10 = calculateRiskScore({
      depthClass: "ankle",
      movingWater: false,
      confidence: 0.85,
      rainMm3h: 10,
      nearbyDistinctOtherDevices3h: 0,
    });
    expect(exact10.rainBonus).toBe(0);
    expect(exact10.score).toBe(25);

    const over10 = calculateRiskScore({
      depthClass: "ankle",
      movingWater: false,
      confidence: 0.85,
      rainMm3h: 10.1,
      nearbyDistinctOtherDevices3h: 0,
    });
    expect(over10.rainBonus).toBe(10);
    expect(over10.score).toBe(35);
    expect(over10.rating).toBe("lower");
  });

  it("adds +10 cluster bonus only with 2+ distinct other devices and hits 0-39 / 40-69 / 70+ bands", () => {
    const oneOther = calculateRiskScore({
      depthClass: "ankle",
      movingWater: false,
      confidence: 0.9,
      rainMm3h: 12,
      nearbyDistinctOtherDevices3h: 1,
    });
    expect(oneOther.clusterBonus).toBe(0);
    expect(oneOther.score).toBe(35);
    expect(oneOther.rating).toBe("lower");

    const twoOthers = calculateRiskScore({
      depthClass: "ankle",
      movingWater: false,
      confidence: 0.9,
      rainMm3h: 12,
      nearbyDistinctOtherDevices3h: 2,
    });
    expect(twoOthers.clusterBonus).toBe(10);
    expect(twoOthers.score).toBe(45);
    expect(twoOthers.rating).toBe("medium");

    const kneeEscalated = calculateRiskScore({
      depthClass: "knee",
      movingWater: false,
      confidence: 0.9,
      rainMm3h: 15,
      nearbyDistinctOtherDevices3h: 3,
    });
    expect(kneeEscalated.score).toBe(75);
    expect(kneeEscalated.rating).toBe("high");
  });

  it("caps numeric score at 100", () => {
    const result = calculateRiskScore({
      depthClass: "waist",
      movingWater: false,
      confidence: 0.95,
      rainMm3h: 25,
      nearbyDistinctOtherDevices3h: 4,
    });
    expect(result.rawTotal).toBe(105);
    expect(result.score).toBe(100);
    expect(result.rating).toBe("high");
  });

  it("treats missing Open-Meteo rain forecast gracefully without adding bonus", () => {
    const result = calculateRiskScore({
      depthClass: "knee",
      movingWater: false,
      confidence: 0.9,
      rainMm3h: null,
      nearbyDistinctOtherDevices3h: 0,
    });
    expect(result.rainUnavailable).toBe(true);
    expect(result.rainBonus).toBe(0);
    expect(result.score).toBe(55);
  });

  it("forces moving water to High even when score is low and confidence is high", () => {
    const result = calculateRiskScore({
      depthClass: "ankle",
      movingWater: true,
      confidence: 0.9,
      rainMm3h: 0,
      nearbyDistinctOtherDevices3h: 0,
    });
    expect(result.score).toBe(25);
    expect(result.movingWaterOverride).toBe(true);
    expect(result.lowConfidence).toBe(false);
    expect(result.rating).toBe("high");
    expect(result.label).toBe("High");
  });

  it("forces moving water to High EVEN WHEN confidence is low (checked before confidence gate)", () => {
    const result = calculateRiskScore({
      depthClass: "ankle",
      movingWater: true,
      confidence: 0.25,
      rainMm3h: 0,
      nearbyDistinctOtherDevices3h: 0,
    });
    expect(result.score).toBe(25);
    expect(result.movingWaterOverride).toBe(true);
    expect(result.lowConfidence).toBe(true);
    expect(result.rating).toBe("high");
    expect(result.label).toBe("High");
  });

  it("shows Uncertain for low confidence when water is NOT moving", () => {
    const result = calculateRiskScore({
      depthClass: "waist",
      movingWater: false,
      confidence: 0.59,
      rainMm3h: 20,
      nearbyDistinctOtherDevices3h: 3,
    });
    expect(result.lowConfidence).toBe(true);
    expect(result.rating).toBe("uncertain");
    expect(result.label).toBe("Uncertain");
  });
});

describe("countNearbyDistinctOtherDevices", () => {
  const nowMs = Date.parse("2026-12-26T12:00:00.000Z");
  const baseLat = 28.6318;
  const baseLng = 77.2249;

  it("counts only distinct OTHER non-demo active devices within 300m and 3h", () => {
    // ~111m north of base
    const nearLat = baseLat + 0.001;
    // ~555m north of base (outside 300m)
    const farLat = baseLat + 0.005;

    const count = countNearbyDistinctOtherDevices({
      lat: baseLat,
      lng: baseLng,
      submitterDeviceHash: "dev-self",
      nowMs,
      reports: [
        // Same device as submitter -> ignored
        {
          lat: nearLat,
          lng: baseLng,
          device_hash: "dev-self",
          created_at: "2026-12-26T11:30:00.000Z",
          expires_at: "2026-12-26T17:30:00.000Z",
          cleared_at: null,
          is_demo: false,
        },
        // Device A reported twice -> counts as 1 distinct device
        {
          lat: nearLat,
          lng: baseLng,
          device_hash: "dev-A",
          created_at: "2026-12-26T11:00:00.000Z",
          expires_at: "2026-12-26T17:00:00.000Z",
          cleared_at: null,
          is_demo: false,
        },
        {
          lat: nearLat,
          lng: baseLng,
          device_hash: "dev-A",
          created_at: "2026-12-26T11:20:00.000Z",
          expires_at: "2026-12-26T17:20:00.000Z",
          cleared_at: null,
          is_demo: false,
        },
        // Demo pin -> ignored
        {
          lat: nearLat,
          lng: baseLng,
          device_hash: "demo-device-1",
          created_at: "2026-12-26T11:50:00.000Z",
          expires_at: null,
          cleared_at: null,
          is_demo: true,
        },
        // Outside 300m -> ignored
        {
          lat: farLat,
          lng: baseLng,
          device_hash: "dev-B",
          created_at: "2026-12-26T11:50:00.000Z",
          expires_at: "2026-12-26T17:50:00.000Z",
          cleared_at: null,
          is_demo: false,
        },
        // Older than 3h -> ignored
        {
          lat: nearLat,
          lng: baseLng,
          device_hash: "dev-C",
          created_at: "2026-12-26T08:59:00.000Z",
          expires_at: "2026-12-26T14:59:00.000Z",
          cleared_at: null,
          is_demo: false,
        },
        // Cleared -> ignored
        {
          lat: nearLat,
          lng: baseLng,
          device_hash: "dev-D",
          created_at: "2026-12-26T11:45:00.000Z",
          expires_at: "2026-12-26T17:45:00.000Z",
          cleared_at: "2026-12-26T11:55:00.000Z",
          is_demo: false,
        },
        // Device E valid -> counts as 2nd distinct other device!
        {
          lat: baseLat,
          lng: baseLng,
          device_hash: "dev-E",
          created_at: "2026-12-26T09:05:00.000Z",
          expires_at: "2026-12-26T15:05:00.000Z",
          cleared_at: null,
          is_demo: false,
        },
      ],
    });

    expect(count).toBe(2);
    expect(haversineMeters(baseLat, baseLng, nearLat, baseLng)).toBeLessThan(300);
    expect(haversineMeters(baseLat, baseLng, farLat, baseLng)).toBeGreaterThan(300);
  });
});
