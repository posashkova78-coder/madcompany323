import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, scheduledPosts } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import { publishSingleScheduledPost } from "@/lib/scheduled-posts";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; postId: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId, postId } = await context.params;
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

    const [post] = await db
      .select()
      .from(scheduledPosts)
      .where(
        and(
          eq(scheduledPosts.id, postId),
          eq(scheduledPosts.conversationId, convId)
        )
      )
      .limit(1);

    if (!post || post.status !== "pending") {
      return NextResponse.json({ error: "Отложенный пост не найден" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    if (body?.action === "publish_now") {
      const msgId = await publishSingleScheduledPost(post.id);
      if (!msgId) {
        return NextResponse.json({ error: "Пост уже опубликован" }, { status: 400 });
      }
      return NextResponse.json({ ok: true, publishedMessageId: msgId });
    }

    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
  } catch (err) {
    console.error("PATCH /api/conversations/[id]/scheduled/[postId] error:", err);
    return NextResponse.json({ error: "Ошибка публикации" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; postId: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId, postId } = await context.params;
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

    await db
      .delete(scheduledPosts)
      .where(
        and(
          eq(scheduledPosts.id, postId),
          eq(scheduledPosts.conversationId, convId),
          eq(scheduledPosts.status, "pending")
        )
      );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/conversations/[id]/scheduled/[postId] error:", err);
    return NextResponse.json({ error: "Не удалось отменить пост" }, { status: 500 });
  }
}
