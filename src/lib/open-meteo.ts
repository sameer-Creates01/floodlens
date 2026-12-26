export interface RainForecastResult {
  rainMm3h: number | null;
  unavailable: boolean;
}

interface OpenMeteoResponse {
  hourly?: {
    time?: string[];
    precipitation?: Array<number | null>;
  };
}

/**
 * Fetches total forecast precipitation (mm) over the next 3 hours from Open-Meteo.
 * Never throws: on network timeout or API failure returns `{ rainMm3h: null, unavailable: true }`
 * so flood reporting remains resilient on slow/flaky networks.
 */
export async function fetchRainForecast3h(
  lat: number,
  lng: number,
  options?: { timeoutMs?: number; nowMs?: number; fetchImpl?: typeof fetch }
): Promise<RainForecastResult> {
  const timeoutMs = options?.timeoutMs ?? 4000;
  const nowMs = options?.nowMs ?? Date.now();
  const fetchImpl = options?.fetchImpl ?? fetch;

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lng.toFixed(4));
  url.searchParams.set("hourly", "precipitation");
  url.searchParams.set("forecast_days", "2");
  url.searchParams.set("timezone", "GMT");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(url.toString(), {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { rainMm3h: null, unavailable: true };
    }

    const data = (await res.json()) as OpenMeteoResponse;
    const times = data.hourly?.time;
    const precip = data.hourly?.precipitation;
    if (!Array.isArray(times) || !Array.isArray(precip) || times.length === 0) {
      return { rainMm3h: null, unavailable: true };
    }

    // Sum the next 3 hourly slots covering [now, now + 3h).
    const currentHourMs = Math.floor(nowMs / 3_600_000) * 3_600_000;
    const windowEndMs = currentHourMs + 3 * 3_600_000;
    let sum = 0;
    let matched = 0;

    for (let i = 0; i < Math.min(times.length, precip.length); i++) {
      const iso = times[i].endsWith("Z") ? times[i] : `${times[i]}Z`;
      const slotMs = Date.parse(iso);
      if (Number.isNaN(slotMs)) continue;
      if (slotMs >= currentHourMs && slotMs < windowEndMs) {
        const val = precip[i];
        if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
          sum += val;
          matched++;
        }
      }
    }

    if (matched === 0) {
      return { rainMm3h: null, unavailable: true };
    }

    return {
      rainMm3h: Math.round(sum * 10) / 10,
      unavailable: false,
    };
  } catch {
    return { rainMm3h: null, unavailable: true };
  } finally {
    clearTimeout(timer);
  }
}
