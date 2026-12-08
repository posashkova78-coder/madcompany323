import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, conversations, giveaways, messages } from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import { sanitizeRichMessageContent } from "@/lib/text-format";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: msgId } = await context.params;
  try {
    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);

    if (!msg) {
      return NextResponse.json({ error: "Сообщение не найдено" }, { status: 404 });
    }

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, msg.conversationId))
      .limit(1);

    const [membership] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, msg.conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json({ error: "Нет доступа к чату" }, { status: 403 });
    }

    // Channel owners and admins have full rights to edit ANY post in the channel
    const isChannelAdmin =
      conv?.type === "channel" &&
      (membership.role === "owner" || membership.role === "admin");

    if (msg.senderId !== auth.user.id && !isChannelAdmin) {
      return NextResponse.json(
        { error: "Редактировать можно только свои сообщения или будучи администратором канала" },
        { status: 403 }
      );
    }

    if (!["text", "image", "file", "giveaway"].includes(msg.kind)) {
      return NextResponse.json(
        { error: "Этот тип сообщения нельзя редактировать" },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const content = sanitizeRichMessageContent(
      String(body?.content ?? "").trim().slice(0, 6000),
      isUserPremiumActive(auth.user)
    );
    if ((msg.kind === "text" || msg.kind === "giveaway") && !content) {
      return NextResponse.json({ error: "Текст не может быть пустым" }, { status: 400 });
    }

    const [updated] = await db
      .update(messages)
      .set({ content, isEdited: true, updatedAt: new Date() })
      .where(eq(messages.id, msgId))
      .returning();

    if (msg.kind === "giveaway") {
      await db
        .update(giveaways)
        .set({ conditions: content })
        .where(eq(giveaways.messageId, msgId))
        .catch(() => {});
    }

    return NextResponse.json({
      message: {
        id: updated.id,
        content: updated.content,
        isEdited: updated.isEdited,
      },
    });
  } catch (err) {
    console.error("PATCH /api/messages/[id] error:", err);
    return NextResponse.json({ error: "Не удалось изменить сообщение" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: msgId } = await context.params;
  try {
    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);

    if (!msg) {
      return NextResponse.json({ error: "Сообщение не найдено" }, { status: 404 });
    }

    const [membership] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, msg.conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    const isAdmin = membership.role === "owner" || membership.role === "admin";
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, msg.conversationId))
      .limit(1);

    const canDelete =
      msg.senderId === auth.user.id ||
      isAdmin ||
      conv?.type === "saved";

    if (!canDelete) {
      return NextResponse.json({ error: "Недостаточно прав для удаления" }, { status: 403 });
    }

    if (conv?.pinnedMessageId === msgId) {
      await db
        .update(conversations)
        .set({ pinnedMessageId: null })
        .where(eq(conversations.id, conv.id));
    }

    await db.delete(messages).where(eq(messages.id, msgId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/messages/[id] error:", err);
    return NextResponse.json({ error: "Не удалось удалить сообщение" }, { status: 500 });
  }
}
