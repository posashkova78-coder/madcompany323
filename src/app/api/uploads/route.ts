import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { uploads } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB (supports video stories)

function safeExtension(filename: string, mime: string): string {
  const fromName = filename.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
  if (fromName.length >= 2 && fromName.length <= 8) return fromName;
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  if (mime.startsWith("audio/webm")) return "webm";
  if (mime.startsWith("audio/ogg")) return "ogg";
  if (mime.startsWith("audio/mpeg")) return "mp3";
  if (mime.startsWith("audio/mp4") || mime === "audio/x-m4a" || mime === "audio/aac") return "m4a";
  if (mime === "audio/wav" || mime === "audio/x-wav") return "wav";
  if (mime === "video/mp4") return "mp4";
  if (mime === "video/webm") return "webm";
  if (mime === "video/quicktime") return "mov";
  if (mime === "application/pdf") return "pdf";
  return "bin";
}

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Файл не найден" }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "Файл пустой" }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Файл слишком большой (максимум 25 МБ)" },
        { status: 413 }
      );
    }

    const mimeType = (file.type || "application/octet-stream").split(";")[0].trim().toLowerCase();
    const originalName = (file.name || "file").replace(/[\r\n/\\]/g, "_").slice(0, 180);
    const ext = safeExtension(originalName, mimeType);
    const id = `${crypto.randomUUID()}.${ext}`;
    const arrBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrBuf);

    await db.insert(uploads).values({
      id,
      ownerId: auth.user.id,
      filename: originalName,
      mimeType,
      sizeBytes: buffer.length,
      data: buffer,
    });

    return NextResponse.json(
      {
        id,
        url: `/api/uploads/${id}`,
        filename: originalName,
        mimeType,
        sizeBytes: buffer.length,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/uploads error:", err);
    return NextResponse.json({ error: "Не удалось загрузить файл" }, { status: 500 });
  }
}
