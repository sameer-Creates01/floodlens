import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeFloodPhoto, isMockAiActive } from "@/lib/gemini";
import { buildDemoReports } from "@/lib/demo-data";

describe("production mock guard & demo pins", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllEnvs();
  });

  it("never enables Mock AI when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GEMINI_API_KEY", "");

    expect(isMockAiActive()).toBe(false);
    await expect(
      analyzeFloodPhoto({
        bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
        mime: "image/jpeg",
        filename: "flood.jpg",
      })
    ).rejects.toThrow(/Mock AI is disabled in production/i);
  });

  it("uses Mock AI in development when GEMINI_API_KEY is unset and handles non-flood", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GEMINI_API_KEY", "");

    expect(isMockAiActive()).toBe(true);
    const nonFlood = await analyzeFloodPhoto({
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
      mime: "image/jpeg",
      filename: "dry-road.jpg",
    });
    expect(nonFlood.aiSource).toBe("mock");
    expect(nonFlood.analysis.is_flood).toBe(false);
  });

  it("includes Minto Road underpass in Delhi Demo pins that never expire", () => {
    const demos = buildDemoReports();
    const minto = demos.find((d) =>
      (d.area_label ?? "").toLowerCase().includes("minto road")
    );
    expect(minto).toBeDefined();
    expect(minto?.is_demo).toBe(true);
    expect(minto?.expires_at).toBeNull();
    expect(demos.every((d) => d.is_demo && d.expires_at === null)).toBe(true);
  });
});
