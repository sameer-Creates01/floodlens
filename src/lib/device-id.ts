import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const DEVICE_COOKIE_NAME = "floodlens_did";

const DEV_EPHEMERAL_SECRET = crypto
  .createHash("sha256")
  .update("floodlens-local-dev-only-secret")
  .digest("hex");

function getHmacSecret(): string {
  const configured = process.env.DEVICE_HMAC_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DEVICE_HMAC_SECRET must be set (min 16 chars) in production."
    );
  }
  return DEV_EPHEMERAL_SECRET;
}

export function hashIdentifier(raw: string, purpose: "device" | "ip"): string {
  return crypto
    .createHmac("sha256", getHmacSecret())
    .update(`${purpose}:${raw}`)
    .digest("hex");
}

export function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "local-unknown";
}

export interface DeviceIdentity {
  rawDeviceId: string;
  deviceHash: string;
  ipHash: string;
  isNewCookie: boolean;
}

export function resolveDeviceIdentity(request: NextRequest): DeviceIdentity {
  const existing = request.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim();
  const validExisting =
    existing && /^[a-f0-9-]{16,64}$/i.test(existing) ? existing : null;

  const rawDeviceId = validExisting ?? crypto.randomUUID();
  return {
    rawDeviceId,
    deviceHash: hashIdentifier(rawDeviceId, "device"),
    ipHash: hashIdentifier(extractClientIp(request), "ip"),
    isNewCookie: validExisting === null,
  };
}

export function attachDeviceCookie(
  response: NextResponse,
  identity: DeviceIdentity
): void {
  if (!identity.isNewCookie) return;
  response.cookies.set(DEVICE_COOKIE_NAME, identity.rawDeviceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 year
  });
}
