import { describe, expect, it, vi } from "vitest";
import { fetchRainForecast3h } from "@/lib/open-meteo";

describe("fetchRainForecast3h", () => {
  const nowMs = Date.parse("2026-12-26T10:15:00.000Z");

  it("sums the next 3 hourly precipitation slots", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          hourly: {
            time: [
              "2026-12-26T09:00",
              "2026-12-26T10:00",
              "2026-12-26T11:00",
              "2026-12-26T12:00",
              "2026-12-26T13:00",
            ],
            precipitation: [5.0, 4.2, 3.8, 3.0, 9.0],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await fetchRainForecast3h(28.63, 77.22, {
      nowMs,
      fetchImpl: mockFetch,
    });
    expect(res).toEqual({ rainMm3h: 11, unavailable: false });
  });

  it("returns unavailable gracefully on network error or HTTP failure", async () => {
    const failFetch = vi.fn().mockRejectedValue(new Error("timeout"));
    expect(
      await fetchRainForecast3h(28.63, 77.22, { nowMs, fetchImpl: failFetch })
    ).toEqual({ rainMm3h: null, unavailable: true });

    const errStatusFetch = vi
      .fn()
      .mockResolvedValue(new Response("error", { status: 503 }));
    expect(
      await fetchRainForecast3h(28.63, 77.22, { nowMs, fetchImpl: errStatusFetch })
    ).toEqual({ rainMm3h: null, unavailable: true });
  });
});
