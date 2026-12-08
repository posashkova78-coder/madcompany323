import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  channelCommentBans,
  conversationMembers,
  messageComments,
  messages,
  users,
} from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import {
  normalizeNameColor,
  normalizeNameFont,
  sanitizeRichMessageContent,
} from "@/lib/text-format";
import type { CommentDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  const { id: msgId } = await context.params;
  try {
    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!msg) {
      return NextResponse.json({ error: "Пост не найден" }, { status: 404 });
    }

    const [[mem], [banRow], rows] = await Promise.all([
      db
        .select({ id: conversationMembers.id, role: conversationMembers.role })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, msg.conversationId),
            eq(conversationMembers.userId, auth.user.id)
          )
        )
        .limit(1),
      db
        .select({ id: channelCommentBans.id })
        .from(channelCommentBans)
        .where(
          and(
            eq(channelCommentBans.conversationId, msg.conversationId),
            eq(channelCommentBans.userId, auth.user.id)
          )
        )
        .limit(1),
      db
        .select({
          comment: messageComments,
          sender: users,
        })
        .from(messageComments)
        .innerJoin(users, eq(users.id, messageComments.senderId))
        .where(eq(messageComments.messageId, msgId))
        .orderBy(asc(messageComments.createdAt)),
    ]);

    if (!mem) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    const comments: CommentDTO[] = rows.map(({ comment, sender }) => {
      const prem = isUserPremiumActive(sender);
      return {
        id: comment.id,
        messageId: comment.messageId,
        senderId: comment.senderId,
        content: comment.content,
        createdAt: new Date(comment.createdAt).toISOString(),
        sender: {
          id: sender.id,
          username: sender.username,
          displayName: sender.displayName,
          avatarUrl: sender.avatarUrl ?? null,
          avatarColor: sender.avatarColor || "#C8FF00",
          nameFont: prem ? normalizeNameFont(sender.nameFont) : "default",
          nameColor: prem ? normalizeNameColor(sender.nameColor) : null,
          isPremium: prem,
          isBot: sender.isBot,
          statusEmoji: sender.statusEmoji ?? null,
        },
      };
    });

    const isAdmin = mem.role === "owner" || mem.role === "admin";
    return NextResponse.json({
      comments,
      isBannedFromComments: Boolean(banRow) && !isAdmin,
    });
  } catch (err) {
    console.error("GET /api/messages/[id]/comments error:", err);
    return NextResponse.json({ error: "Ошибка загрузки комментариев" }, { status: 500 });
  }
}

export async function POST(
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
      return NextResponse.json({ error: "Пост не найден" }, { status: 404 });
    }

    const [[mem], [banRow]] = await Promise.all([
      db
        .select({ id: conversationMembers.id, role: conversationMembers.role })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, msg.conversationId),
            eq(conversationMembers.userId, auth.user.id)
          )
        )
        .limit(1),
      db
        .select({ id: channelCommentBans.id })
        .from(channelCommentBans)
        .where(
          and(
            eq(channelCommentBans.conversationId, msg.conversationId),
            eq(channelCommentBans.userId, auth.user.id)
          )
        )
        .limit(1),
    ]);

    if (!mem) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    const isAdmin = mem.role === "owner" || mem.role === "admin";
    if (banRow && !isAdmin) {
      return NextResponse.json(
        {
          error: "Вы заблокированы в комментариях этого канала администратором",
          code: "COMMENT_BANNED",
        },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const isPrem = isUserPremiumActive(auth.user);
    const content = sanitizeRichMessageContent(
      String(body?.content ?? "").trim().slice(0, 2000),
      isPrem
    );
    if (!content) {
      return NextResponse.json({ error: "Введите комментарий" }, { status: 400 });
    }

    const [created] = await db
      .insert(messageComments)
      .values({
        id: crypto.randomUUID(),
        messageId: msgId,
        senderId: auth.user.id,
        content,
      })
      .returning();

    return NextResponse.json(
      {
        comment: {
          id: created.id,
          messageId: created.messageId,
          senderId: created.senderId,
          content: created.content,
          createdAt: new Date(created.createdAt).toISOString(),
          sender: {
            id: auth.user.id,
            username: auth.user.username,
            displayName: auth.user.displayName,
            avatarUrl: auth.user.avatarUrl ?? null,
            avatarColor: auth.user.avatarColor || "#C8FF00",
            nameFont: isPrem ? normalizeNameFont(auth.user.nameFont) : "default",
            nameColor: isPrem ? normalizeNameColor(auth.user.nameColor) : null,
            isPremium: isPrem,
            isBot: auth.user.isBot,
            statusEmoji: auth.user.statusEmoji ?? null,
          },
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/messages/[id]/comments error:", err);
    return NextResponse.json({ error: "Не удалось добавить комментарий" }, { status: 500 });
  }
}
