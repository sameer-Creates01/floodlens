import { SAFETY_CONSTANTS } from "./types";

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

const ALLOWED_MIMES = new Set<string>(["image/jpeg", "image/png", "image/webp"]);

export interface ImageValidationResult {
  ok: true;
  mime: AllowedImageMime;
  ext: "jpg" | "png" | "webp";
  size: number;
}

export interface ImageValidationError {
  ok: false;
  error: string;
  status: 400 | 413 | 415;
}

/** Detects actual image format from file magic bytes (never trusts client header alone). */
export function detectImageMimeFromMagicBytes(bytes: Uint8Array): AllowedImageMime | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" ???? "WEBP"
  const isRiff =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  const isWebp =
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (isRiff && isWebp) {
    return "image/webp";
  }

  return null;
}

export function validateUploadedImage(params: {
  bytes: Uint8Array;
  declaredMime: string;
  maxBytes?: number;
}): ImageValidationResult | ImageValidationError {
  const { bytes, declaredMime, maxBytes = SAFETY_CONSTANTS.MAX_IMAGE_BYTES } = params;

  if (bytes.byteLength === 0) {
    return { ok: false, error: "Uploaded photo is empty.", status: 400 };
  }

  if (bytes.byteLength > maxBytes) {
    return {
      ok: false,
      error: `Photo exceeds the ${Math.round(maxBytes / 1024)} KB upload limit. Please retry compression.`,
      status: 413,
    };
  }

  if (!ALLOWED_MIMES.has(declaredMime)) {
    return {
      ok: false,
      error: "Only JPEG, PNG, or WebP photos are accepted.",
      status: 415,
    };
  }

  const sniffed = detectImageMimeFromMagicBytes(bytes);
  if (!sniffed) {
    return {
      ok: false,
      error: "File contents do not match a valid JPEG, PNG, or WebP image.",
      status: 415,
    };
  }

  const ext = sniffed === "image/jpeg" ? "jpg" : sniffed === "image/png" ? "png" : "webp";
  return { ok: true, mime: sniffed, ext, size: bytes.byteLength };
}
