import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  channelCommentBans,
  conversationMembers,
  conversations,
  users,
} from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import type { ChannelCommentBanDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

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
      .select({
        ban: channelCommentBans,
        target: users,
      })
      .from(channelCommentBans)
      .innerJoin(users, eq(users.id, channelCommentBans.userId))
      .where(eq(channelCommentBans.conversationId, convId))
      .orderBy(desc(channelCommentBans.createdAt));

    const bans: ChannelCommentBanDTO[] = rows.map(({ ban, target }) => ({
      id: ban.id,
      userId: target.id,
      username: target.username,
      displayName: target.displayName,
      avatarUrl: target.avatarUrl ?? null,
      avatarColor: target.avatarColor || "#C8FF00",
      bannedAt: new Date(ban.createdAt).toISOString(),
    }));

    return NextResponse.json({ bans });
  } catch (err) {
    console.error("GET /api/conversations/[id]/comment-bans error:", err);
    return NextResponse.json({ error: "Ошибка загрузки списка банов" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId } = await context.params;
  try {
    const [[conv], [myMem]] = await Promise.all([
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
      return NextResponse.json({ error: "Канал не найден" }, { status: 404 });
    }

    if (!myMem || (myMem.role !== "owner" && myMem.role !== "admin")) {
      return NextResponse.json(
        { error: "Банить в комментариях может только администратор канала" },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const targetUserId = String(body?.userId ?? "").trim();
    if (!targetUserId || targetUserId === auth.user.id) {
      return NextResponse.json({ error: "Некорректный пользователь" }, { status: 400 });
    }

    const [targetMem] = await db
      .select({ role: conversationMembers.role })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, convId),
          eq(conversationMembers.userId, targetUserId)
        )
      )
      .limit(1);

    if (targetMem?.role === "owner") {
      return NextResponse.json(
        { error: "Нельзя забанить создателя канала" },
        { status: 403 }
      );
    }
    if (targetMem?.role === "admin" && myMem.role !== "owner") {
      return NextResponse.json(
        { error: "Нельзя забанить другого администратора" },
        { status: 403 }
      );
    }

    const [targetUser] = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (!targetUser) {
      return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
    }

    await db
      .insert(channelCommentBans)
      .values({
        id: crypto.randomUUID(),
        conversationId: convId,
        userId: targetUser.id,
        bannedById: auth.user.id,
      })
      .onConflictDoNothing();

    return NextResponse.json(
      { ok: true, userId: targetUser.id, username: targetUser.username },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/conversations/[id]/comment-bans error:", err);
    return NextResponse.json(
      { error: "Не удалось забанить пользователя" },
      { status: 500 }
    );
  }
}
