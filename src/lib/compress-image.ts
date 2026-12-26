import { SAFETY_CONSTANTS } from "./types";

export interface CompressedImage {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  exifStripped: true;
}

const TARGET_MAX_BYTES = Math.floor(SAFETY_CONSTANTS.MAX_IMAGE_BYTES * 0.92); // ~942 KB buffer under 1 MB

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Could not encode compressed image."));
        else resolve(blob);
      },
      mime,
      quality
    );
  });
}

/**
 * Loads an image onto an HTML canvas and re-encodes it as JPEG below 1 MB.
 * Redrawing onto `<canvas>` automatically strips ALL EXIF, GPS, and camera metadata.
 */
export async function compressImageAndStripExif(
  inputFile: File,
  options?: { maxEdge?: number; targetBytes?: number }
): Promise<CompressedImage> {
  if (!inputFile.type.startsWith("image/")) {
    throw new Error("Please select an image file (JPEG, PNG, or WebP).");
  }

  const maxEdgeStart = options?.maxEdge ?? 1280;
  const targetBytes = options?.targetBytes ?? TARGET_MAX_BYTES;

  // createImageBitmap applies EXIF orientation cleanly in modern browsers before we redraw.
  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;
  let srcWidth = 0;
  let srcHeight = 0;

  try {
    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(inputFile, { imageOrientation: "from-image" });
      } catch {
        bitmap = await createImageBitmap(inputFile);
      }
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
    } else {
      const url = URL.createObjectURL(inputFile);
      try {
        imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Could not read this image file."));
          el.src = url;
        });
        srcWidth = imgEl.naturalWidth;
        srcHeight = imgEl.naturalHeight;
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    if (srcWidth === 0 || srcHeight === 0) {
      throw new Error("Invalid image dimensions.");
    }

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image processing is unavailable in this browser.");
    }

    const dimensionSteps = [maxEdgeStart, 1024, 800, 640];
    const qualitySteps = [0.82, 0.72, 0.62, 0.5, 0.4];

    for (const maxEdge of dimensionSteps) {
      const scale = Math.min(1, maxEdge / Math.max(srcWidth, srcHeight));
      const width = Math.max(1, Math.round(srcWidth * scale));
      const height = Math.max(1, Math.round(srcHeight * scale));

      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap ?? imgEl!, 0, 0, width, height);

      for (const quality of qualitySteps) {
        const blob = await canvasToBlob(canvas, "image/jpeg", quality);
        if (blob.size <= targetBytes) {
          const baseName = inputFile.name.replace(/\.[^.]+$/, "") || "flood-report";
          const file = new File([blob], `${baseName}.jpg`, {
            type: "image/jpeg",
            lastModified: Date.now(),
          });
          return {
            file,
            originalBytes: inputFile.size,
            compressedBytes: file.size,
            width,
            height,
            exifStripped: true,
          };
        }
      }
    }

    throw new Error(
      "Could not compress this photo under 1 MB. Please try a closer or lower-resolution photo."
    );
  } finally {
    bitmap?.close();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
