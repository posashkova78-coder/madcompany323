import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, messageComments, messages } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: commentId } = await context.params;
  try {
    const [comment] = await db
      .select()
      .from(messageComments)
      .where(eq(messageComments.id, commentId))
      .limit(1);
    if (!comment) {
      return NextResponse.json({ error: "Комментарий не найден" }, { status: 404 });
    }

    const [msg] = await db
      .select({ conversationId: messages.conversationId })
      .from(messages)
      .where(eq(messages.id, comment.messageId))
      .limit(1);

    let isAdmin = false;
    if (msg) {
      const [mem] = await db
        .select({ role: conversationMembers.role })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, msg.conversationId),
            eq(conversationMembers.userId, auth.user.id)
          )
        )
        .limit(1);
      isAdmin = mem?.role === "owner" || mem?.role === "admin";
    }

    if (comment.senderId !== auth.user.id && !isAdmin) {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    await db.delete(messageComments).where(eq(messageComments.id, commentId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/comments/[id] error:", err);
    return NextResponse.json({ error: "Ошибка удаления" }, { status: 500 });
  }
}
