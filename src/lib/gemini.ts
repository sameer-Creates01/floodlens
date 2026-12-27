import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  analyzeWithSingleRetry,
  FLOOD_ANALYSIS_PROMPT,
  GEMINI_RESPONSE_JSON_SCHEMA,
} from "./gemini-schema";
import type { AiSource, FloodAnalysisRaw } from "./types";

export class AiServiceConfigError extends Error {
  readonly status = 503;
  constructor(message: string) {
    super(message);
    this.name = "AiServiceConfigError";
  }
}

const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const PER_CALL_TIMEOUT_MS = 20_000;
const AI_BUDGET_MS = 42_000; // stays under the route's 60s limit

export interface AnalyzePhotoResult {
  analysis: FloodAnalysisRaw;
  aiSource: AiSource;
}

/**
 * Returns true ONLY when running outside production AND no GEMINI_API_KEY is configured.
 * Production builds NEVER fall back to Mock AI.
 */
export function isMockAiActive(): boolean {
  const hasKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  if (hasKey) return false;
  return process.env.NODE_ENV !== "production";
}

/**
 * Deterministic Mock AI strictly for local development/demo without API keys.
 * Supports testing every branch via filename keywords (or defaults to knee-deep flood):
 * - dry / noflood / no-flood / clear / road  -> is_flood: false
 * - moving / rush / current / fast           -> moving_water: true (ankle if combined with ankle/lowconf)
 * - lowconf / blurry / dark / uncertain      -> confidence: 0.42
 * - waist / deep                             -> depth_class: 'waist'
 * - ankle / shallow                          -> depth_class: 'ankle'
 */
export function runMockFloodAnalysis(filename: string): FloodAnalysisRaw {
  const name = filename.toLowerCase();

  const isNonFlood =
    /\b(dry|noflood|no-flood|no_flood|nonflood|non-flood|clear)\b/.test(name) ||
    name.includes("no-flood") ||
    name.includes("no_flood") ||
    name.includes("nonflood") ||
    name.includes("dry-road");

  if (isNonFlood) {
    return {
      is_flood: false,
      depth_class: "none",
      moving_water: false,
      hazards: [],
      confidence: 0.88,
      reasoning:
        "[Mock AI] Sample non-flood classification: roadway surface appears dry with no standing or flowing floodwater detected.",
    };
  }

  const movingWater = /moving|rush|current|flow|fast/.test(name);
  const lowConfidence = /lowconf|low-conf|low_conf|blur|dark|uncertain/.test(name);
  const depthClass = /waist|deep/.test(name)
    ? "waist"
    : /ankle|shallow/.test(name)
      ? "ankle"
      : "knee";

  const hazards: string[] = [];
  if (depthClass === "waist") {
    hazards.push("submerged vehicles risk", "hidden open drains");
  } else if (depthClass === "knee") {
    hazards.push("submerged kerb", "open drain risk");
  } else {
    hazards.push("slippery surface", "hidden potholes");
  }
  if (movingWater) {
    hazards.push("visible current");
  }
  if (lowConfidence) {
    hazards.push("poor visibility");
  }

  return {
    is_flood: true,
    depth_class: depthClass,
    moving_water: movingWater,
    hazards,
    confidence: lowConfidence ? 0.42 : depthClass === "waist" ? 0.84 : 0.78,
    reasoning: `[Mock AI] Local dev analysis for "${filename.slice(0, 48)}": estimated ${depthClass}-deep water${movingWater ? " with visible flow" : ""}${lowConfidence ? " under low visibility" : ""}. Connect GEMINI_API_KEY for real vision analysis.`,
  };
}

/**
 * Analyzes an uploaded street photo using Gemini Vision API (strict JSON + Zod + 1 retry).
 * Uses Mock AI ONLY in non-production when GEMINI_API_KEY is unset.
 */
export async function analyzeFloodPhoto(params: {
  bytes: Uint8Array;
  mime: string;
  filename: string;
}): Promise<AnalyzePhotoResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      throw new AiServiceConfigError(
        "GEMINI_API_KEY is missing in production. Mock AI is disabled in production."
      );
    }
    return {
      analysis: runMockFloodAnalysis(params.filename),
      aiSource: "mock",
    };
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";
  const ai = new GoogleGenAI({ apiKey });
  const base64Data = Buffer.from(params.bytes).toString("base64");

  const deadline = Date.now() + AI_BUDGET_MS;

  const analysis = await analyzeWithSingleRetry(async (attempt, previousError) => {
    const promptText =
      attempt === 1
        ? FLOOD_ANALYSIS_PROMPT
        : `${FLOOD_ANALYSIS_PROMPT}\n\nIMPORTANT: Your previous response failed strict JSON validation (${previousError}). Return ONLY valid JSON matching the exact schema with no markdown fences or extra keys.`;

    const call = async (name: string) => {
      const timeout = Math.min(PER_CALL_TIMEOUT_MS, deadline - Date.now());
      if (timeout < 3_000) throw new Error("Gemini time budget used up");
      const started = Date.now();
      try {
        const response = await ai.models.generateContent({
          model: name,
          contents: [
            { inlineData: { mimeType: params.mime, data: base64Data } },
            promptText,
          ],
          config: {
            abortSignal: AbortSignal.timeout(timeout),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseJsonSchema: GEMINI_RESPONSE_JSON_SCHEMA,
          },
        });
        console.log(`[gemini] ${name} ok in ${Date.now() - started}ms`);
        return response;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        console.error(
          `[gemini] ${name} failed after ${Date.now() - started}ms: ${reason.slice(0, 300)}`
        );
        throw new Error(`Gemini request failed (${name})`);
      }
    };

    let response;
    try {
      response = await call(model);
    } catch (err) {
      if (model === FALLBACK_MODEL) throw err;
      response = await call(FALLBACK_MODEL);
    }

    return response.text ?? "";
  });

  return {
    analysis,
    aiSource: "gemini",
  };
}
