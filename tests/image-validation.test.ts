import { describe, expect, it } from "vitest";
import { validateUploadedImage } from "@/lib/image-validation";

const JPEG_HEADER = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x00,
]);

const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
]);

describe("validateUploadedImage", () => {
  it("accepts valid JPEG and PNG under 1 MB", () => {
    expect(
      validateUploadedImage({ bytes: JPEG_HEADER, declaredMime: "image/jpeg" })
    ).toMatchObject({ ok: true, mime: "image/jpeg", ext: "jpg" });

    expect(
      validateUploadedImage({ bytes: PNG_HEADER, declaredMime: "image/png" })
    ).toMatchObject({ ok: true, mime: "image/png", ext: "png" });
  });

  it("rejects spoofed MIME with non-image magic bytes", () => {
    const fake = new TextEncoder().encode("<script>alert(1)</script>");
    const res = validateUploadedImage({ bytes: fake, declaredMime: "image/jpeg" });
    expect(res).toMatchObject({ ok: false, status: 415 });
  });

  it("rejects files over 1 MB and disallowed MIME types", () => {
    const tooBig = new Uint8Array(1024 * 1024 + 1);
    tooBig.set(JPEG_HEADER);
    expect(
      validateUploadedImage({ bytes: tooBig, declaredMime: "image/jpeg" })
    ).toMatchObject({ ok: false, status: 413 });

    expect(
      validateUploadedImage({ bytes: JPEG_HEADER, declaredMime: "image/svg+xml" })
    ).toMatchObject({ ok: false, status: 415 });
  });
});
