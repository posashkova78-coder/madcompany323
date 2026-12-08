import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, conversations, scheduledPosts } from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import {
  ensureScheduledPostsScheduler,
  publishDueScheduledPosts,
} from "@/lib/scheduled-posts";
import {
  parseStrictGiveawayDate,
  sanitizeRichMessageContent,
} from "@/lib/text-format";
import type { ScheduledPostDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

function toDto(r: typeof scheduledPosts.$inferSelect): ScheduledPostDTO {
  return {
    id: r.id,
    conversationId: r.conversationId,
    senderId: r.senderId,
    kind: (r.kind === "image" || r.kind === "file" ? r.kind : "text"),
    content: r.content,
    attachmentUrl: r.attachmentUrl ?? null,
    attachmentName: r.attachmentName ?? null,
    attachmentMime: r.attachmentMime ?? null,
    attachmentSize: r.attachmentSize ?? null,
    scheduledAt: new Date(r.scheduledAt).toISOString(),
    scheduledAtLabel: r.scheduledAtLabel,
    status: r.status as ScheduledPostDTO["status"],
    createdAt: new Date(r.createdAt).toISOString(),
  };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  ensureScheduledPostsScheduler();
  await publishDueScheduledPosts(false).catch(() => {});

  const { id: convId } = await context.params;
  try {
    const [mem] = await db
      .select({ role: conversationMembers.role })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, convId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!mem || (mem.role !== "owner" && mem.role !== "admin")) {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    const rows = await db
      .select()
      .from(scheduledPosts)
      .where(
        and(
          eq(scheduledPosts.conversationId, convId),
          eq(scheduledPosts.status, "pending")
        )
      )
      .orderBy(asc(scheduledPosts.scheduledAt));

    return NextResponse.json({ posts: rows.map(toDto) });
  } catch (err) {
    console.error("GET /api/conversations/[id]/scheduled error:", err);
    return NextResponse.json(
      { error: "Ошибка загрузки отложенных постов" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  ensureScheduledPostsScheduler();
  const { id: convId } = await context.params;
  try {
    const [[conv], [mem]] = await Promise.all([
      db.select().from(conversations).where(eq(conversations.id, convId)).limit(1),
      db
        .select({ role: conversationMembers.role })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            eq(conversationMembers.userId, auth.user.id)
          )
        )
        .limit(1),
    ]);

    if (!conv || conv.type !== "channel") {
      return NextResponse.json(
        { error: "Посты на таймер доступны только в каналах" },
        { status: 400 }
      );
    }

    if (!mem || (mem.role !== "owner" && mem.role !== "admin")) {
      return NextResponse.json(
        { error: "Планировать посты могут только создатель и администраторы канала" },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const isPrem = isUserPremiumActive(auth.user);
    const content = sanitizeRichMessageContent(
      String(body.content ?? "").trim().slice(0, 6000),
      isPrem
    );

    let attachmentUrl: string | null = null;
    if (typeof body.attachmentUrl === "string" && body.attachmentUrl.trim()) {
      const raw = body.attachmentUrl.trim();
      if (raw.startsWith("/api/uploads/") || /^https?:\/\//i.test(raw)) {
        attachmentUrl = raw.startsWith("/api/uploads/") ? raw.split("?")[0] : raw;
      }
    }

    const kind =
      attachmentUrl && body.kind === "file"
        ? "file"
        : attachmentUrl
          ? "image"
          : "text";

    if (!content && !attachmentUrl) {
      return NextResponse.json(
        { error: "Добавьте текст или фото для отложенного поста" },
        { status: 400 }
      );
    }

    const tzOffset =
      typeof body.tzOffsetMinutes === "number" ? body.tzOffsetMinutes : 0;
    const parsed = parseStrictGiveawayDate(String(body.scheduledAtText ?? ""), tzOffset);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    if (parsed.date.getTime() <= Date.now() + 10_000) {
      return NextResponse.json(
        { error: "Время публикации должно быть в будущем" },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(scheduledPosts)
      .values({
        id: crypto.randomUUID(),
        conversationId: convId,
        senderId: auth.user.id,
        kind,
        content,
        attachmentUrl,
        attachmentName:
          typeof body.attachmentName === "string"
            ? body.attachmentName.trim().slice(0, 200) || null
            : attachmentUrl
              ? "photo.jpg"
              : null,
        attachmentMime:
          typeof body.attachmentMime === "string"
            ? body.attachmentMime.trim().slice(0, 120) || null
            : null,
        attachmentSize:
          typeof body.attachmentSize === "number" && body.attachmentSize >= 0
            ? Math.floor(body.attachmentSize)
            : null,
        scheduledAt: parsed.date,
        scheduledAtLabel: parsed.label,
        status: "pending",
      })
      .returning();

    return NextResponse.json({ post: toDto(created) }, { status: 201 });
  } catch (err) {
    console.error("POST /api/conversations/[id]/scheduled error:", err);
    return NextResponse.json(
      { error: "Не удалось запланировать пост" },
      { status: 500 }
    );
  }
}
