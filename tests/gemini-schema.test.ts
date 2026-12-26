import { describe, expect, it, vi } from "vitest";
import {
  analyzeWithSingleRetry,
  parseAndValidateFloodAnalysis,
} from "@/lib/gemini-schema";

describe("gemini-schema", () => {
  it("accepts valid strict JSON and markdown-fenced JSON", () => {
    const valid = JSON.stringify({
      is_flood: true,
      depth_class: "knee",
      moving_water: true,
      hazards: ["submerged kerb"],
      confidence: 0.85,
      reasoning: "Water covers car tyres halfway up the hub.",
    });

    expect(parseAndValidateFloodAnalysis(valid).depth_class).toBe("knee");
    expect(
      parseAndValidateFloodAnalysis("```json\n" + valid + "\n```").moving_water
    ).toBe(true);
  });

  it("rejects is_flood: true with depth_class: none and extra unknown fields", () => {
    expect(() =>
      parseAndValidateFloodAnalysis(
        JSON.stringify({
          is_flood: true,
          depth_class: "none",
          moving_water: false,
          hazards: [],
          confidence: 0.9,
          reasoning: "Standing water visible across street.",
        })
      )
    ).toThrow(/depth_class/);

    expect(() =>
      parseAndValidateFloodAnalysis(
        JSON.stringify({
          is_flood: false,
          depth_class: "none",
          moving_water: false,
          hazards: [],
          confidence: 0.9,
          reasoning: "Dry asphalt street scene.",
          risk_score: 0, // forbidden extra field
        })
      )
    ).toThrow(/schema validation/);
  });

  it("retries once on malformed JSON and succeeds on second attempt", async () => {
    const invoke = vi
      .fn<(attempt: number, prevErr?: string) => Promise<string>>()
      .mockResolvedValueOnce("not valid json {{{")
      .mockResolvedValueOnce(
        JSON.stringify({
          is_flood: false,
          depth_class: "none",
          moving_water: false,
          hazards: [],
          confidence: 0.92,
          reasoning: "No waterlogging visible on this dry road.",
        })
      );

    const out = await analyzeWithSingleRetry(invoke);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke.mock.calls[1][1]).toMatch(/not valid JSON/i);
    expect(out.is_flood).toBe(false);
  });

  it("fails after retrying once if both attempts return bad output", async () => {
    const invoke = vi.fn().mockResolvedValue('{"bad": true}');
    await expect(analyzeWithSingleRetry(invoke)).rejects.toThrow(/after retry/i);
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});
