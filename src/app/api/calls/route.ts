import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  calls,
  conversationMembers,
  conversations,
  messages,
  userBlocks,
  users,
} from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import {
  getBlockStatus,
  getSingleCallDTO,
  getUserCalls,
} from "@/lib/messenger-queries";
import { sendPushToUsers } from "@/lib/push";
import { stripFormattingTags } from "@/lib/text-format";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const data = await getUserCalls(auth.user.id);
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/calls error:", err);
    return NextResponse.json({ error: "Ошибка загрузки звонков" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const body = await req.json().catch(() => null);
    const conversationId = String(body?.conversationId ?? "").trim();
    const callType = body?.callType === "video" ? "video" : "audio";

    if (!conversationId) {
      return NextResponse.json({ error: "Выберите чат для звонка" }, { status: 400 });
    }

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    if (!conv) {
      return NextResponse.json({ error: "Чат не найден" }, { status: 404 });
    }

    if (conv.type === "saved" || conv.type === "channel") {
      return NextResponse.json(
        { error: "Звонки доступны в личных чатах и группах" },
        { status: 400 }
      );
    }

    const [myMem] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!myMem) {
      return NextResponse.json({ error: "Нет доступа к чату" }, { status: 403 });
    }

    let calleeId: string | null = null;
    const pushRecipientIds: string[] = [];

    if (conv.type === "direct") {
      const [peerMem] = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, conversationId),
            ne(conversationMembers.userId, auth.user.id)
          )
        )
        .limit(1);

      if (peerMem) {
        calleeId = peerMem.userId;
        const [peerUser] = await db
          .select({
            allowCalls: users.allowCalls,
            displayName: users.displayName,
            isBot: users.isBot,
          })
          .from(users)
          .where(eq(users.id, peerMem.userId))
          .limit(1);

        if (peerUser?.isBot) {
          return NextResponse.json(
            { error: "Звонки боту недоступны — напишите сообщение" },
            { status: 400 }
          );
        }

        const block = await getBlockStatus(auth.user.id, peerMem.userId);
        if (block.blockedByA) {
          return NextResponse.json(
            { error: "Вы заблокировали этого пользователя" },
            { status: 403 }
          );
        }
        if (block.blockedByB) {
          return NextResponse.json(
            { error: "Пользователь ограничил входящие звонки" },
            { status: 403 }
          );
        }

        if (peerUser && !peerUser.allowCalls) {
          return NextResponse.json(
            { error: `${stripFormattingTags(peerUser.displayName)} запретил(а) входящие звонки` },
            { status: 403 }
          );
        }
        pushRecipientIds.push(peerMem.userId);
      }
    } else if (conv.type === "group") {
      const otherMembers = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, conversationId),
            ne(conversationMembers.userId, auth.user.id)
          )
        );
      if (otherMembers.length > 0) {
        const ids = otherMembers.map((m) => m.userId);
        const [allowedUsers, blockedRows] = await Promise.all([
          db
            .select({ id: users.id })
            .from(users)
            .where(
              and(
                inArray(users.id, ids),
                eq(users.allowCalls, true),
                eq(users.isBot, false)
              )
            ),
          db
            .select({ blockerId: userBlocks.blockerId })
            .from(userBlocks)
            .where(eq(userBlocks.blockedId, auth.user.id)),
        ]);
        const blockedSet = new Set(blockedRows.map((b) => b.blockerId));
        for (const u of allowedUsers) {
          if (!blockedSet.has(u.id)) pushRecipientIds.push(u.id);
        }
      }
    }

    const callId = crypto.randomUUID();
    const now = new Date();

    // Close any previous unanswered ringing calls started by this user so calls never overlap
    await db
      .update(calls)
      .set({ status: "missed", endedAt: now })
      .where(and(eq(calls.callerId, auth.user.id), eq(calls.status, "ringing")))
      .catch(() => {});

    await db.insert(calls).values({
      id: callId,
      conversationId,
      callerId: auth.user.id,
      calleeId,
      callType,
      status: "ringing",
      durationSec: 0,
      createdAt: now,
    });

    await db.insert(messages).values({
      id: crypto.randomUUID(),
      conversationId,
      senderId: auth.user.id,
      kind: "call",
      content: callType === "video" ? "Видеозвонок" : "Аудиозвонок",
      reactions: {},
      createdAt: now,
      updatedAt: now,
    });

    await db
      .update(conversations)
      .set({ lastMessageAt: now })
      .where(eq(conversations.id, conversationId));

    // Send urgent background Web Push with call vibration pattern
    if (pushRecipientIds.length > 0) {
      const callerName = stripFormattingTags(auth.user.displayName);
      void sendPushToUsers(pushRecipientIds, {
        type: "call",
        title:
          callType === "video"
            ? `📹 Входящий видеозвонок`
            : `📞 Входящий аудиозвонок`,
        body:
          conv.type === "group"
            ? `${callerName} звонит в группу «${stripFormattingTags(conv.title)}»`
            : `${callerName} (@${auth.user.username}) звонит вам`,
        tag: `mc-call-${callId}`,
        url: `/?chat=${encodeURIComponent(conversationId)}&call=${encodeURIComponent(callId)}`,
        conversationId,
        callId,
        callType,
        requireInteraction: true,
        vibrate: [400, 200, 400, 200, 600, 250, 400, 200, 600],
      }).catch(() => {});
    }

    const dto = await getSingleCallDTO(callId, auth.user.id);
    return NextResponse.json({ call: dto }, { status: 201 });
  } catch (err) {
    console.error("POST /api/calls error:", err);
    return NextResponse.json({ error: "Не удалось начать звонок" }, { status: 500 });
  }
}
