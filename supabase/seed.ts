import { createClient } from "@supabase/supabase-js";
import { buildDemoReports } from "../src/lib/demo-data";

async function main() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.");
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const demoRows = buildDemoReports().map((r) => ({
    id: r.id,
    lat: r.lat,
    lng: r.lng,
    area_label: r.area_label,
    image_path: r.image_path,
    image_url: r.image_url,
    depth_class: r.depth_class,
    moving_water: r.moving_water,
    hazards: r.hazards,
    confidence: r.confidence,
    reasoning: r.reasoning,
    rain_mm_3h: r.rain_mm_3h,
    rain_unavailable: r.rain_unavailable,
    nearby_count_3h: r.nearby_count_3h,
    risk_score: r.risk_score,
    risk_rating: r.risk_rating,
    risk_label: r.risk_label,
    moving_water_override: r.moving_water_override,
    low_confidence: r.low_confidence,
    ai_source: r.ai_source,
    is_demo: true,
    device_hash: r.device_hash,
    created_at: r.created_at,
    expires_at: null, // Never expire for judging
    cleared_at: null,
    clear_votes_count: 0,
    still_flooded_count: 0,
  }));

  const { error } = await supabase
    .from("reports")
    .upsert(demoRows, { onConflict: "id" });

  if (error) {
    console.error("Failed to seed Delhi Demo pins:", error.message);
    process.exit(1);
  }

  console.log(`Seeded ${demoRows.length} non-expiring Delhi Demo pins into Supabase.`);
}

main();
