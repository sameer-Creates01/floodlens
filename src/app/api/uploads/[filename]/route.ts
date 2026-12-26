import { NextResponse } from "next/server";
import { getRepository } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const repo = getRepository();

  if (!repo.readLocalImage) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const file = await repo.readLocalImage(filename);
  if (!file) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  return new NextResponse(Buffer.from(file.bytes), {
    status: 200,
    headers: {
      "Content-Type": file.mime,
      "Cache-Control": "public, max-age=3600, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
