import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, count, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  conversationMembers,
  conversations,
  giveaways,
  messages,
  polls,
  userBlocks,
  users,
} from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import { handleIncomingBotMessage, isConversationWithBot } from "@/lib/bot";
import { ensureGiveawayScheduler } from "@/lib/giveaways";
import { syncSingleLegacyConversation } from "@/lib/legacy-bridge";
import {
  getBlockStatus,
  getConversationMessages,
  getSingleMessageDTO,
} from "@/lib/messenger-queries";
import { sendPushToUsers } from "@/lib/push";
import { ensureScheduledPostsScheduler } from "@/lib/scheduled-posts";
import {
  parseStrictGiveawayDate,
  sanitizeRichMessageContent,
  stripFormattingTags,
} from "@/lib/text-format";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const url = new URL(req.url);
  const isPoll = url.searchParams.get("poll") === "1";
  const limitParam = Number(url.searchParams.get("limit") ?? "100");
  const limit = Number.isFinite(limitParam) ? Math.max(20, Math.min(250, limitParam)) : 100;
  const beforeParam = url.searchParams.get("before");
  const beforeDate = beforeParam ? new Date(beforeParam) : null;
  const validBefore =
    beforeDate && !Number.isNaN(beforeDate.getTime()) ? beforeDate : null;

  const auth = await getAuthFromRequest(req, !isPoll);
  if (!auth) return unauthorizedResponse();

  ensureGiveawayScheduler();
  const { id: convId } = await context.params;
  try {
    const [row] = await db
      .select({
        memberId: conversationMembers.id,
        convType: conversations.type,
        legacyId: conversations.legacyId,
      })
      .from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(
        and(
          eq(conversationMembers.conversationId, convId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: "Нет доступа к чату" }, { status: 403 });
    }

    if (!isPoll && !validBefore && auth.legacyToken && row.legacyId) {
      const [cntRow] = await db
        .select({ value: count() })
        .from(messages)
        .where(eq(messages.conversationId, convId));
      if (Number(cntRow?.value ?? 0) === 0) {
        await syncSingleLegacyConversation(
          convId,
          row.legacyId,
          row.convType,
          auth.user.id,
          auth.legacyToken
        ).catch(() => {});
      }
    }

    const viewerIsPremium = isUserPremiumActive(auth.user);
    const list = await getConversationMessages(convId, auth.user.id, !validBefore, {
      limit,
      before: validBefore,
      viewerIsPremium,
      convType: row.convType,
      trackViews: !isPoll,
    });
    return NextResponse.json({
      messages: list,
      hasMore: list.length === limit,
    });
  } catch (err) {
    console.error("GET /api/conversations/[id]/messages error:", err);
    return NextResponse.json({ error: "Ошибка загрузки сообщений" }, { status: 500 });
  }
}

async function notifyRecipients(params: {
  conv: typeof conversations.$inferSelect;
  sender: typeof users.$inferSelect;
  msgId: string;
  kind: string;
  content: string;
  attachmentName?: string | null;
}) {
  const { conv, sender, msgId, kind, content, attachmentName } = params;
  if (conv.type === "saved") return;

  const memberRows = await db
    .select({
      userId: conversationMembers.userId,
      isMuted: conversationMembers.isMuted,
    })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conv.id),
        ne(conversationMembers.userId, sender.id)
      )
    );

  if (memberRows.length === 0) return;

  const blockedByRows = await db
    .select({ blockerId: userBlocks.blockerId })
    .from(userBlocks)
    .where(eq(userBlocks.blockedId, sender.id));
  const blockedBySet = new Set(blockedByRows.map((b) => b.blockerId));

  const targetIds = memberRows
    .filter((m) => !m.isMuted && !blockedBySet.has(m.userId))
    .map((m) => m.userId);

  if (targetIds.length === 0) return;

  const cleanSender = stripFormattingTags(sender.displayName);
  const cleanConvTitle = stripFormattingTags(conv.title);
  const cleanText = stripFormattingTags(content, true);

  let bodyText = cleanText;
  if (kind === "image") bodyText = cleanText ? `📷 ${cleanText}` : "📷 Фотография";
  else if (kind === "voice") bodyText = "🎙️ Голосовое сообщение";
  else if (kind === "gif") bodyText = "🎞️ GIF-анимация";
  else if (kind === "sticker") bodyText = `✨ Стикер ${content || ""}`.trim();
  else if (kind === "poll") bodyText = `📊 Опрос: ${cleanText || "голосование"}`;
  else if (kind === "giveaway") bodyText = `🎁 Новый розыгрыш: ${cleanText || "участвуйте!"}`;
  else if (kind === "file") bodyText = `📎 ${attachmentName || "Файл"}`;

  const title =
    conv.type === "channel"
      ? `📢 ${cleanConvTitle || "Канал"}`
      : conv.type === "group"
        ? `${cleanConvTitle || "Группа"} · ${cleanSender}`
        : cleanSender;

  await sendPushToUsers(targetIds, {
    type: kind === "giveaway" ? "giveaway" : "message",
    title,
    body: (bodyText || "Новое сообщение").slice(0, 180),
    tag: `mc-msg-${conv.id}`,
    url: `/?chat=${encodeURIComponent(conv.id)}&post=${encodeURIComponent(msgId)}`,
    conversationId: conv.id,
    messageId: msgId,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  ensureGiveawayScheduler();
  const { id: convId } = await context.params;
  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convId))
      .limit(1);

    if (!conv) {
      return NextResponse.json({ error: "Чат не найден" }, { status: 404 });
    }

    const [membership] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, convId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json({ error: "Нет доступа к чату" }, { status: 403 });
    }

    // Channel publishing permissions: owner and admin have full publishing rights
    if (
      conv.type === "channel" &&
      membership.role !== "owner" &&
      membership.role !== "admin"
    ) {
      return NextResponse.json(
        { error: "Публиковать посты могут только создатель и администраторы канала" },
        { status: 403 }
      );
    }

    // Blacklist check for direct messages
    if (conv.type === "direct") {
      const [peerMem] = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            ne(conversationMembers.userId, auth.user.id)
          )
        )
        .limit(1);

      if (peerMem) {
        const block = await getBlockStatus(auth.user.id, peerMem.userId);
        if (block.blockedByA) {
          return NextResponse.json(
            { error: "Вы заблокировали этого пользователя. Разблокируйте его для отправки сообщений." },
            { status: 403 }
          );
        }
        if (block.blockedByB) {
          return NextResponse.json(
            { error: "Вы не можете отправлять сообщения этому пользователю" },
            { status: 403 }
          );
        }
      }
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const now = new Date();
    const msgId = crypto.randomUUID();
    const isBotChat = conv.type === "direct" && (await isConversationWithBot(convId));

    // Forward message flow
    if (typeof body.forwardFromMessageId === "string" && body.forwardFromMessageId.trim()) {
      const sourceId = body.forwardFromMessageId.trim();
      const [srcMsg] = await db
        .select()
        .from(messages)
        .where(eq(messages.id, sourceId))
        .limit(1);

      if (!srcMsg) {
        return NextResponse.json({ error: "Исходное сообщение не найдено" }, { status: 404 });
      }

      const [srcMem] = await db
        .select({ id: conversationMembers.id })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, srcMsg.conversationId),
            eq(conversationMembers.userId, auth.user.id)
          )
        )
        .limit(1);

      if (!srcMem) {
        return NextResponse.json(
          { error: "Нет доступа к исходному сообщению" },
          { status: 403 }
        );
      }

      const [srcConv] = await db
        .select({ type: conversations.type, title: conversations.title })
        .from(conversations)
        .where(eq(conversations.id, srcMsg.conversationId))
        .limit(1);

      const [srcSender] = await db
        .select({ displayName: users.displayName })
        .from(users)
        .where(eq(users.id, srcMsg.senderId))
        .limit(1);

      const rawFrom =
        srcMsg.forwardedFromName ||
        (srcConv?.type === "channel"
          ? srcConv.title
          : srcSender?.displayName || "Участник");
      const forwardedFromName = stripFormattingTags(rawFrom) || "Участник";

      if (srcMsg.kind === "sticker" && !isUserPremiumActive(auth.user)) {
        return NextResponse.json(
          {
            error: "Премиум-стикеры доступны только с подпиской MC Premium",
            code: "PREMIUM_REQUIRED",
          },
          { status: 403 }
        );
      }
      const fwdKind = srcMsg.kind === "giveaway" ? (srcMsg.attachmentUrl ? "image" : "text") : srcMsg.kind;

      await db.insert(messages).values({
        id: msgId,
        conversationId: convId,
        senderId: auth.user.id,
        kind: fwdKind,
        content:
          srcMsg.kind === "giveaway"
            ? `🎁 Розыгрыш:\n${srcMsg.content}`
            : srcMsg.content,
        attachmentUrl: srcMsg.attachmentUrl,
        attachmentName: srcMsg.attachmentName,
        attachmentMime: srcMsg.attachmentMime,
        attachmentSize: srcMsg.attachmentSize,
        voiceDurationSec: srcMsg.voiceDurationSec,
        voiceWaveform: srcMsg.voiceWaveform,
        voiceTranscript: srcMsg.voiceTranscript,
        voiceSpeechDraft: srcMsg.voiceSpeechDraft,
        forwardedFromName,
        reactions: {},
        viewsCount: conv.type === "channel" ? 1 : 0,
        createdAt: now,
        updatedAt: now,
      });

      if (srcMsg.kind === "poll") {
        const [srcPoll] = await db
          .select()
          .from(polls)
          .where(eq(polls.messageId, srcMsg.id))
          .limit(1);
        if (srcPoll) {
          await db.insert(polls).values({
            id: crypto.randomUUID(),
            messageId: msgId,
            question: srcPoll.question,
            options: srcPoll.options,
            isAnonymous: srcPoll.isAnonymous,
            allowMultiple: srcPoll.allowMultiple,
            correctOptionId: srcPoll.correctOptionId,
            isClosed: false,
          });
        }
      }

      await db
        .update(conversations)
        .set({ lastMessageAt: now })
        .where(eq(conversations.id, convId));

      await db
        .update(conversationMembers)
        .set({ lastReadAt: now, typingUntil: null })
        .where(eq(conversationMembers.id, membership.id));

      if (isBotChat) {
        await handleIncomingBotMessage({
          conversationId: convId,
          sender: auth.user,
          messageId: msgId,
          kind: fwdKind,
          content: srcMsg.content,
          attachmentUrl: srcMsg.attachmentUrl,
          attachmentName: srcMsg.attachmentName,
        }).catch(() => {});
      } else {
        void notifyRecipients({
          conv,
          sender: auth.user,
          msgId,
          kind: fwdKind,
          content: srcMsg.content,
          attachmentName: srcMsg.attachmentName,
        }).catch(() => {});
      }

      return NextResponse.json({ id: msgId, ok: true }, { status: 201 });
    }

    const kind = String(body.kind ?? "text");
    const allowedKinds = [
      "text",
      "image",
      "file",
      "voice",
      "gif",
      "sticker",
      "poll",
      "giveaway",
    ];
    if (!allowedKinds.includes(kind)) {
      return NextResponse.json({ error: "Неподдерживаемый тип сообщения" }, { status: 400 });
    }

    const senderIsPremium = isUserPremiumActive(auth.user);

    // Animated & neon stickers are strictly Premium-only
    if (kind === "sticker" && !senderIsPremium) {
      return NextResponse.json(
        {
          error: "Анимированные и неоновые стикеры доступны только с MC Premium",
          code: "PREMIUM_REQUIRED",
        },
        { status: 403 }
      );
    }

    // Colored message text ([color=#HEX]) and inline Premium animated emojis ([pe:id]) are strictly Premium-only
    const content = sanitizeRichMessageContent(
      String(body.content ?? "").trim().slice(0, 6000),
      senderIsPremium
    );
    let replyToId: string | null = null;
    if (typeof body.replyToId === "string" && body.replyToId.trim()) {
      const [replyTarget] = await db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.id, body.replyToId.trim()),
            eq(messages.conversationId, convId)
          )
        )
        .limit(1);
      if (replyTarget) replyToId = replyTarget.id;
    }

    let attachmentUrl: string | null = null;
    if (typeof body.attachmentUrl === "string" && body.attachmentUrl.trim()) {
      const raw = body.attachmentUrl.trim();
      if (
        raw.startsWith("/api/uploads/") ||
        raw.startsWith("/stickers/") ||
        raw.startsWith("/gifs/") ||
        /^https?:\/\//i.test(raw)
      ) {
        attachmentUrl = raw.startsWith("/api/uploads/") ? raw.split("?")[0] : raw;
      }
    }

    const attachmentName =
      typeof body.attachmentName === "string"
        ? body.attachmentName.trim().slice(0, 200) || null
        : null;
    const attachmentMime =
      typeof body.attachmentMime === "string"
        ? body.attachmentMime.trim().slice(0, 120) || null
        : null;
    const attachmentSize =
      typeof body.attachmentSize === "number" && body.attachmentSize >= 0
        ? Math.floor(body.attachmentSize)
        : null;
    const voiceDurationSec =
      typeof body.voiceDurationSec === "number" && body.voiceDurationSec >= 0
        ? Math.min(3600, Math.floor(body.voiceDurationSec))
        : null;
    const voiceWaveform = Array.isArray(body.voiceWaveform)
      ? body.voiceWaveform
          .map((n: unknown) => Math.max(8, Math.min(100, Math.round(Number(n) || 30))))
          .slice(0, 48)
      : null;
    const voiceSpeechDraft =
      kind === "voice" && typeof body.voiceSpeechDraft === "string" && body.voiceSpeechDraft.trim()
        ? body.voiceSpeechDraft.trim().slice(0, 4000)
        : null;

    if (kind === "text" && !content) {
      return NextResponse.json({ error: "Введите текст сообщения" }, { status: 400 });
    }

    let storedContent = content;

    if (kind === "giveaway") {
      if (conv.type !== "channel") {
        return NextResponse.json(
          { error: "Розыгрыши доступны только в каналах" },
          { status: 400 }
        );
      }
      const gw = body.giveaway;
      if (!gw || typeof gw !== "object") {
        return NextResponse.json(
          { error: "Некорректные данные розыгрыша" },
          { status: 400 }
        );
      }
      const conditions = sanitizeRichMessageContent(
        String(gw.conditions ?? "").trim().slice(0, 4000),
        senderIsPremium
      );
      if (conditions.length < 3) {
        return NextResponse.json(
          { error: "Введите текст условий розыгрыша" },
          { status: 400 }
        );
      }
      const winnersCount = Number(gw.winnersCount);
      if (!Number.isInteger(winnersCount) || winnersCount < 1 || winnersCount > 50) {
        return NextResponse.json(
          { error: "Количество победителей должно быть числом от 1 до 50" },
          { status: 400 }
        );
      }
      const tzOffset =
        typeof gw.tzOffsetMinutes === "number" ? gw.tzOffsetMinutes : 0;
      const parsedDate = parseStrictGiveawayDate(String(gw.endsAtText ?? ""), tzOffset);
      if (!parsedDate.ok) {
        return NextResponse.json({ error: parsedDate.error }, { status: 400 });
      }
      if (parsedDate.date.getTime() <= Date.now() + 10_000) {
        return NextResponse.json(
          { error: "Дата и время подведения итогов должны быть в будущем" },
          { status: 400 }
        );
      }

      let imageUrl: string | null = null;
      if (typeof gw.imageUrl === "string" && gw.imageUrl.trim()) {
        const raw = gw.imageUrl.trim();
        if (raw.startsWith("/api/uploads/") || /^https?:\/\//i.test(raw)) {
          imageUrl = raw.startsWith("/api/uploads/") ? raw.split("?")[0] : raw;
        }
      }

      storedContent = conditions;
      attachmentUrl = imageUrl;

      await db.insert(messages).values({
        id: msgId,
        conversationId: convId,
        senderId: auth.user.id,
        kind: "giveaway",
        content: conditions,
        attachmentUrl: imageUrl,
        attachmentName: imageUrl ? "giveaway.jpg" : null,
        replyToId,
        reactions: {},
        viewsCount: 1,
        createdAt: now,
        updatedAt: now,
      });

      await db.insert(giveaways).values({
        id: crypto.randomUUID(),
        messageId: msgId,
        conversationId: convId,
        createdById: auth.user.id,
        conditions,
        imageUrl,
        winnersCount,
        endsAt: parsedDate.date,
        endsAtLabel: parsedDate.label,
        status: "active",
        winnerIds: [],
        createdAt: now,
      });
    } else if (kind === "poll") {
      const pollInput = body.poll;
      if (!pollInput || typeof pollInput !== "object") {
        return NextResponse.json({ error: "Некорректные данные опроса" }, { status: 400 });
      }
      const question = String(pollInput.question ?? "").trim().slice(0, 300);
      const rawOptions = Array.isArray(pollInput.options)
        ? pollInput.options
            .map((o: unknown) => String(o ?? "").trim().slice(0, 160))
            .filter(Boolean)
            .slice(0, 10)
        : [];
      if (!question || rawOptions.length < 2) {
        return NextResponse.json(
          { error: "Введите вопрос и минимум 2 варианта ответа" },
          { status: 400 }
        );
      }

      storedContent = question;
      const options = rawOptions.map((text: string) => ({
        id: crypto.randomUUID(),
        text,
      }));
      const correctIdx =
        typeof pollInput.correctOptionIndex === "number" &&
        pollInput.correctOptionIndex >= 0 &&
        pollInput.correctOptionIndex < options.length
          ? pollInput.correctOptionIndex
          : null;
      const correctOptionId = correctIdx !== null ? options[correctIdx].id : null;

      await db.insert(messages).values({
        id: msgId,
        conversationId: convId,
        senderId: auth.user.id,
        kind: "poll",
        content: question,
        replyToId,
        reactions: {},
        viewsCount: conv.type === "channel" ? 1 : 0,
        createdAt: now,
        updatedAt: now,
      });

      await db.insert(polls).values({
        id: crypto.randomUUID(),
        messageId: msgId,
        question,
        options,
        isAnonymous: Boolean(pollInput.isAnonymous),
        allowMultiple: correctOptionId ? false : Boolean(pollInput.allowMultiple),
        correctOptionId,
        isClosed: false,
      });
    } else {
      await db.insert(messages).values({
        id: msgId,
        conversationId: convId,
        senderId: auth.user.id,
        kind,
        content,
        attachmentUrl,
        attachmentName,
        attachmentMime,
        attachmentSize,
        voiceDurationSec,
        voiceWaveform,
        voiceSpeechDraft,
        replyToId,
        reactions: {},
        viewsCount: conv.type === "channel" ? 1 : 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    await db
      .update(conversations)
      .set({ lastMessageAt: now })
      .where(eq(conversations.id, convId));

    await db
      .update(conversationMembers)
      .set({ lastReadAt: now, typingUntil: null })
      .where(eq(conversationMembers.id, membership.id));

    if (isBotChat) {
      await handleIncomingBotMessage({
        conversationId: convId,
        sender: auth.user,
        messageId: msgId,
        kind,
        content: storedContent,
        attachmentUrl,
        attachmentName,
      }).catch((err) => console.error("Bot handler error:", err));
    } else {
      void notifyRecipients({
        conv,
        sender: auth.user,
        msgId,
        kind,
        content: storedContent,
        attachmentName,
      }).catch(() => {});
    }

    const created = await getSingleMessageDTO(
      msgId,
      conv.type,
      auth.user.id,
      senderIsPremium
    );

    return NextResponse.json({ id: msgId, message: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/conversations/[id]/messages error:", err);
    return NextResponse.json(
      { error: "Не удалось отправить сообщение" },
      { status: 500 }
    );
  }
}
