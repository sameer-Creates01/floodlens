import { z } from "zod";
import type { FloodAnalysisRaw } from "./types";

/**
 * Strict Zod schema for Gemini flood analysis output.
 * Enforces cross-field consistency:
 * - If is_flood is true, depth_class must be 'ankle' | 'knee' | 'waist'.
 * - If is_flood is false, depth_class is normalized to 'none' and moving_water is false.
 */
export const floodAnalysisSchema = z
  .object({
    is_flood: z.boolean(),
    depth_class: z.enum(["none", "ankle", "knee", "waist"]),
    moving_water: z.boolean(),
    hazards: z.array(z.string().trim().min(1).max(80)).max(8),
    confidence: z.number().finite().min(0).max(1),
    reasoning: z.string().trim().min(5).max(500),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.is_flood && val.depth_class === "none") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["depth_class"],
        message: "depth_class must be ankle, knee, or waist when is_flood is true",
      });
    }
  });

export const GEMINI_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    is_flood: { type: "boolean" },
    depth_class: {
      type: "string",
      enum: ["none", "ankle", "knee", "waist"],
    },
    moving_water: { type: "boolean" },
    hazards: {
      type: "array",
      items: { type: "string" },
    },
    confidence: {
      type: "number",
      minimum: 0,
      maximum: 1,
    },
    reasoning: { type: "string" },
  },
  required: [
    "is_flood",
    "depth_class",
    "moving_water",
    "hazards",
    "confidence",
    "reasoning",
  ],
  additionalProperties: false,
} as const;

export const FLOOD_ANALYSIS_PROMPT = [
  "You are a street-level flood image classifier for FloodLens.",
  "Analyze this single outdoor photo and return ONLY strict JSON matching the schema.",
  "Do NOT calculate a risk score or declare a location safe.",
  "Rules:",
  "- is_flood: true ONLY if visible standing or flowing floodwater/waterlogging covers a street, underpass, footpath, or ground area. Dry streets, indoor photos, rain on windows, puddles under 2cm on normal wet asphalt, or unrelated scenes => is_flood: false.",
  "- depth_class: 'none' when is_flood is false. When is_flood is true, estimate relative to tyres, kerbs, pedestrians, or bollards: 'ankle' (<15cm), 'knee' (15-50cm), 'waist' (>50cm).",
  "- moving_water: true if you see visible current, wakes, ripples around obstacles, rushing flow, or white water.",
  "- hazards: short plain-English hazard phrases visible (e.g. 'submerged kerb', 'open drain risk', 'stalled vehicle', 'electrical pole nearby', 'poor visibility'). Empty array if none visible.",
  "- confidence: number from 0.0 to 1.0 reflecting how clear and unambiguous the visual evidence is (blurry, dark, occluded, or ambiguous images should score below 0.6).",
  "- reasoning: 1-2 concise sentences explaining what visual cues determined flood status, depth, flow, and uncertainty.",
].join("\n");

/** Extracts and validates JSON from a raw model response string. */
export function parseAndValidateFloodAnalysis(rawText: string): FloodAnalysisRaw {
  const trimmed = rawText.trim();
  // Strip accidental markdown fences if a model ignores MIME instruction.
  const jsonText = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("AI response was not valid JSON");
  }

  const result = floodAnalysisSchema.safeParse(parsed);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    throw new Error(`AI response failed schema validation: ${details}`);
  }

  return result.data;
}

/**
 * Runs `invoke` and validates output with Zod; retries ONCE on invalid JSON
 * or schema failure, then throws.
 */
export async function analyzeWithSingleRetry(
  invoke: (attempt: number, previousError?: string) => Promise<string>
): Promise<FloodAnalysisRaw> {
  let firstError: string | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const raw = await invoke(attempt, firstError);
    try {
      return parseAndValidateFloodAnalysis(raw);
    } catch (err) {
      firstError = err instanceof Error ? err.message : "Invalid AI output";
      if (attempt === 2) {
        throw new Error(`AI output invalid after retry: ${firstError}`);
      }
    }
  }
  throw new Error("Unreachable retry loop exit");
}
