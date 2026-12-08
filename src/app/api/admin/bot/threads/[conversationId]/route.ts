import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { botLogs, conversations, messages, users } from "@/db/schema";
import {
  getAuthFromRequest,
  isBotOwnerUser,
  serializeUser,
  unauthorizedResponse,
} from "@/lib/auth";
import { ensureSystemBot } from "@/lib/bot";
import { sendPushToUsers } from "@/lib/push";
import { extractAnimatedReactionsFromText } from "@/lib/reactions";
import { stripFormattingTags } from "@/lib/text-format";
import type { BotLogDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ conversationId: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  if (!isBotOwnerUser(auth.user)) {
    return NextResponse.json(
      { error: "Доступно только владельцу @madcompany" },
      { status: 403 }
    );
  }

  const { conversationId } = await context.params;
  try {
    const rows = await db
      .select()
      .from(botLogs)
      .where(eq(botLogs.conversationId, conversationId))
      .orderBy(asc(botLogs.createdAt));

    await db
      .update(botLogs)
      .set({ isReadByOwner: true })
      .where(
        and(
          eq(botLogs.conversationId, conversationId),
          eq(botLogs.isReadByOwner, false)
        )
      );

    let threadUser = null;
    if (rows[0]?.userId) {
      const [u] = await db
        .select()
        .from(users)
        .where(eq(users.id, rows[0].userId))
        .limit(1);
      if (u) threadUser = serializeUser(u);
    }

    const logs: BotLogDTO[] = rows.map((r) => ({
      id: r.id,
      conversationId: r.conversationId,
      userId: r.userId,
      messageId: r.messageId ?? null,
      direction: r.direction as BotLogDTO["direction"],
      kind: r.kind,
      content: r.content,
      attachmentUrl: r.attachmentUrl ?? null,
      attachmentName: r.attachmentName ?? null,
      detectedReactions: r.detectedReactions ?? [],
      isReadByOwner: true,
      createdAt: new Date(r.createdAt).toISOString(),
    }));

    return NextResponse.json({ user: threadUser, logs });
  } catch (err) {
    console.error("GET /api/admin/bot/threads/[conversationId] error:", err);
    return NextResponse.json({ error: "Ошибка загрузки переписки" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ conversationId: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  if (!isBotOwnerUser(auth.user)) {
    return NextResponse.json(
      { error: "Доступно только владельцу @madcompany" },
      { status: 403 }
    );
  }

  const { conversationId } = await context.params;
  try {
    const body = await req.json().catch(() => null);
    const content = String(body?.content ?? "").trim().slice(0, 4000);
    if (!content) {
      return NextResponse.json({ error: "Введите текст ответа" }, { status: 400 });
    }

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      return NextResponse.json({ error: "Диалог не найден" }, { status: 404 });
    }

    const [firstLog] = await db
      .select({ userId: botLogs.userId })
      .from(botLogs)
      .where(eq(botLogs.conversationId, conversationId))
      .limit(1);
    if (!firstLog) {
      return NextResponse.json({ error: "Участник диалога не найден" }, { status: 404 });
    }

    const bot = await ensureSystemBot();
    if (!bot) {
      return NextResponse.json({ error: "Системный бот недоступен" }, { status: 500 });
    }

    const now = new Date();
    const msgId = crypto.randomUUID();
    const detected = extractAnimatedReactionsFromText(content).map((r) => r.emoji);

    await db.insert(messages).values({
      id: msgId,
      conversationId,
      senderId: bot.id,
      kind: "text",
      content,
      reactions: {},
      createdAt: now,
      updatedAt: now,
    });

    await db
      .update(conversations)
      .set({ lastMessageAt: now })
      .where(eq(conversations.id, conversationId));

    const [logRow] = await db
      .insert(botLogs)
      .values({
        id: crypto.randomUUID(),
        conversationId,
        userId: firstLog.userId,
        messageId: msgId,
        direction: "owner_reply",
        kind: "text",
        content,
        detectedReactions: detected,
        isReadByOwner: true,
        createdAt: now,
      })
      .returning();

    void sendPushToUsers([firstLog.userId], {
      type: "message",
      title: "MC PREMIUM 💎",
      body: stripFormattingTags(content, true).slice(0, 180),
      tag: `mc-msg-${conversationId}`,
      url: `/?chat=${encodeURIComponent(conversationId)}&post=${encodeURIComponent(msgId)}`,
      conversationId,
      messageId: msgId,
    }).catch(() => {});

    return NextResponse.json(
      {
        ok: true,
        log: {
          id: logRow.id,
          conversationId: logRow.conversationId,
          userId: logRow.userId,
          messageId: logRow.messageId,
          direction: logRow.direction,
          kind: logRow.kind,
          content: logRow.content,
          attachmentUrl: null,
          attachmentName: null,
          detectedReactions: detected,
          isReadByOwner: true,
          createdAt: now.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/bot/threads/[conversationId] error:", err);
    return NextResponse.json({ error: "Не удалось отправить ответ" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ conversationId: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  if (!isBotOwnerUser(auth.user)) {
    return NextResponse.json(
      { error: "Доступно только владельцу @madcompany" },
      { status: 403 }
    );
  }

  const { conversationId } = await context.params;
  try {
    await db.delete(botLogs).where(eq(botLogs.conversationId, conversationId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/bot/threads/[conversationId] error:", err);
    return NextResponse.json({ error: "Не удалось очистить журнал" }, { status: 500 });
  }
}
