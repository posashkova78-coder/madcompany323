import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, conversations, messages } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import { syncSingleLegacyConversation } from "@/lib/legacy-bridge";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId } = await context.params;
  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convId))
      .limit(1);

    if (!conv || conv.type !== "channel") {
      return NextResponse.json({ error: "Канал не найден" }, { status: 404 });
    }

    await db
      .insert(conversationMembers)
      .values({
        id: crypto.randomUUID(),
        conversationId: convId,
        userId: auth.user.id,
        role: "member",
        lastReadAt: new Date(),
      })
      .onConflictDoNothing();

    // If this is a discovered legacy channel, pull its posts when a legacy-linked user subscribes
    if (conv.legacyId && auth.legacyToken) {
      await syncSingleLegacyConversation(
        conv.id,
        conv.legacyId,
        conv.type,
        auth.user.id,
        auth.legacyToken
      ).catch(() => {});
    }

    return NextResponse.json({ ok: true, conversationId: convId });
  } catch (err) {
    console.error("POST /api/conversations/[id]/join error:", err);
    return NextResponse.json({ error: "Не удалось подписаться" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId } = await context.params;
  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convId))
      .limit(1);

    if (!conv || (conv.type !== "group" && conv.type !== "channel")) {
      return NextResponse.json({ error: "Нельзя покинуть этот чат" }, { status: 400 });
    }

    const deleted = await db
      .delete(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, convId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .returning();

    if (deleted.length > 0 && conv.type === "group") {
      const now = new Date();
      await db.insert(messages).values({
        id: crypto.randomUUID(),
        conversationId: convId,
        senderId: auth.user.id,
        kind: "system",
        content: `${auth.user.displayName} покинул(а) группу`,
        reactions: {},
        createdAt: now,
        updatedAt: now,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/conversations/[id]/join error:", err);
    return NextResponse.json({ error: "Не удалось выйти" }, { status: 500 });
  }
}
