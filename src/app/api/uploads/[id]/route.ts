import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages, uploads, users } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import {
  fetchAndCacheLegacyUpload,
  getAnyActiveLegacyToken,
} from "@/lib/legacy-bridge";

export const dynamic = "force-dynamic";

const SAFE_ID_RE = /^[a-zA-Z0-9._-]{1,180}$/;
const INLINE_SAFE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/wav",
  "audio/x-wav",
  "audio/flac",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  const { id } = await context.params;
  if (!id || !SAFE_ID_RE.test(id)) {
    return NextResponse.json({ error: "Файл не найден" }, { status: 404 });
  }

  try {
    let [fileRow] = await db
      .select()
      .from(uploads)
      .where(eq(uploads.id, id))
      .limit(1);

    if (!fileRow) {
      const targetUrl = `/api/uploads/${id}`;
      let tokenToUse = auth.legacyToken;

      if (!tokenToUse) {
        const [refUser] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.avatarUrl, targetUrl))
          .limit(1);
        const [refConv] = !refUser
          ? await db
              .select({ id: conversations.id })
              .from(conversations)
              .where(eq(conversations.avatarUrl, targetUrl))
              .limit(1)
          : [null];
        const [refMsg] =
          !refUser && !refConv
            ? await db
                .select({ id: messages.id })
                .from(messages)
                .where(eq(messages.attachmentUrl, targetUrl))
                .limit(1)
            : [null];

        if (refUser || refConv || refMsg) {
          tokenToUse = await getAnyActiveLegacyToken();
        }
      }

      if (tokenToUse) {
        const fetched = await fetchAndCacheLegacyUpload(id, tokenToUse, auth.user.id);
        if (fetched) fileRow = fetched;
      }
    }

    if (!fileRow) {
      return NextResponse.json({ error: "Файл не найден" }, { status: 404 });
    }

    const totalSize = fileRow.data.length;
    const etag = `"mc-${id}-${totalSize}"`;
    const ifNoneMatch = req.headers.get("if-none-match");
    if (ifNoneMatch && ifNoneMatch === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "private, max-age=604800, immutable",
        },
      });
    }

    const mime = (fileRow.mimeType || "application/octet-stream").toLowerCase();
    const isInlineSafe = INLINE_SAFE_MIMES.has(mime);
    const contentType = isInlineSafe ? mime : "application/octet-stream";
    const safeFilename = fileRow.filename.replace(/["\\\r\n]/g, "_");
    const disposition = isInlineSafe
      ? `inline; filename="${safeFilename}"`
      : `attachment; filename="${safeFilename}"`;

    // Support HTTP Range requests (206 Partial Content) for fast audio/voice/video streaming
    const rangeHeader = req.headers.get("range");
    if (rangeHeader && rangeHeader.startsWith("bytes=")) {
      const [startStr, endStr] = rangeHeader.slice(6).split("-");
      const start = Math.max(0, parseInt(startStr || "0", 10) || 0);
      const end = endStr
        ? Math.min(totalSize - 1, parseInt(endStr, 10) || totalSize - 1)
        : totalSize - 1;
      if (start >= 0 && start <= end && end < totalSize) {
        const chunk = fileRow.data.subarray(start, end + 1);
        return new NextResponse(new Uint8Array(chunk), {
          status: 206,
          headers: {
            "Content-Type": contentType,
            "Content-Range": `bytes ${start}-${end}/${totalSize}`,
            "Accept-Ranges": "bytes",
            "Content-Length": String(chunk.length),
            "Content-Disposition": disposition,
            "X-Content-Type-Options": "nosniff",
            ETag: etag,
            "Cache-Control": "private, max-age=604800, immutable",
          },
        });
      }
    }

    return new NextResponse(new Uint8Array(fileRow.data), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(totalSize),
        "Accept-Ranges": "bytes",
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        ETag: etag,
        "Cache-Control": "private, max-age=604800, immutable",
      },
    });
  } catch (err) {
    console.error("GET /api/uploads/[id] error:", err);
    return NextResponse.json({ error: "Ошибка загрузки файла" }, { status: 500 });
  }
}
