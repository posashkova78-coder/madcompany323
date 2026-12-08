import crypto from "crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  botLogs,
  conversationMembers,
  conversations,
  messages,
  users,
} from "@/db/schema";
import { BOT_OWNER_USERNAME } from "@/lib/auth";
import { parsePremiumReaction } from "@/lib/premium-emojis";
import { sendPushToUsers } from "@/lib/push";
import {
  ANIMATED_REACTIONS,
  ANIMATED_REACTIONS_COUNT,
  extractAnimatedReactionsFromText,
  findAnimatedReaction,
} from "@/lib/reactions";
import { stripFormattingTags } from "@/lib/text-format";

export const SYSTEM_BOT_USERNAME = "mc_bot";
export const SYSTEM_BOT_DISPLAY_NAME = "MC PREMIUM";
export const SYSTEM_BOT_ID = "mc-system-bot-001";
export const PREMIUM_PRICE_TEXT = "199 рублей";
export const PREMIUM_PAYMENT_URL = "https://www.donationalerts.com/r/NoUser69";

export const BOT_WELCOME_MESSAGE = [
  `[pe:mc] **MC PREMIUM** — официальный бот оплаты подписки [pe:neon_crown] [pe:neon_spark]`,
  ``,
  `[pe:neon_diamond] **Стоимость подписки: ${PREMIUM_PRICE_TEXT}**`,
  ``,
  `[pe:sparkles] **Что входит в MC Premium:**`,
  `[pe:camera] **Публикация историй (Stories)** — фото, видео и текст на 6–48 часов для всей сети со списком просмотров и реакциями`,
  `[pe:neon_bolt] **100 анимированных премиум-эмодзи** (включая **20 неоновых**) — для вставки в сообщения, посты, комментарии, истории и реакции`,
  `[pe:neon_star] **11 премиум-шрифтов, цвет и анимация ника** — эксклюзивные шрифты, 12 цветов и светящаяся подсветка Premium`,
  `[pe:neon_fire] **До 3 реакций одновременно** — на любое сообщение, пост и историю (вместо одной)`,
  `[pe:bolt] **Анимированные и неоновые стикеры** — полный доступ ко всем пакам (включая **«Неон PRO»**) и их пересылка`,
  `[pe:palette] **Цветной текст в сообщениях и постах** — 12 ярких неоновых оттенков`,
  `[pe:magic] **Перевод голосовых в текст (Voice-to-Text)** — быстрая расшифровка голосовых кнопкой \`→A\``,
  `[pe:vip] **Фирменный значок Premium** — анимированная отметка рядом с вашим никнеймом во всех чатах`,
  ``,
  `[pe:card] **Как оплатить (${PREMIUM_PRICE_TEXT}):**`,
  `1. Перейдите по ссылке и оплатите **${PREMIUM_PRICE_TEXT}**: ${PREMIUM_PAYMENT_URL}`,
  `2. В комментарии к переводу укажите ваш \`@юзернейм\` (при желании прикрепите скриншот чека прямо в этот чат).`,
  `3. [pe:neon_boom] **ОБЯЗАТЕЛЬНО после оплаты напишите сюда «я оплатил(а)»!**`,
  `> **Внимание:** если не написать **«я оплатил(а)»** в этот чат, **MC Premium не будет приобретён и активирован**!`,
  ``,
  `[pe:neon_rocket] *Этот бот создан исключительно для оплаты и активации подписки MC Premium.* [pe:check]`,
].join("\n");

let cachedBot: { row: typeof users.$inferSelect; ts: number } | null = null;
const BOT_CACHE_TTL_MS = 15_000;

export async function ensureSystemBot(force = false): Promise<typeof users.$inferSelect | null> {
  if (!force && cachedBot && Date.now() - cachedBot.ts < BOT_CACHE_TTL_MS) {
    return cachedBot.row;
  }

  try {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.username, SYSTEM_BOT_USERNAME))
      .limit(1);

    if (existing) {
      if (
        !existing.isBot ||
        !existing.isPremium ||
        existing.displayName !== SYSTEM_BOT_DISPLAY_NAME
      ) {
        const [upd] = await db
          .update(users)
          .set({
            displayName: SYSTEM_BOT_DISPLAY_NAME,
            roleTitle: `Оплата MC Premium · ${PREMIUM_PRICE_TEXT}`,
            bio: `Официальный бот оплаты подписки MC Premium (${PREMIUM_PRICE_TEXT}). После оплаты обязательно напишите «я оплатил(а)».`,
            isBot: true,
            isPremium: true,
            allowCalls: false,
            status: "online",
          })
          .where(eq(users.id, existing.id))
          .returning();
        cachedBot = { row: upd, ts: Date.now() };
        return upd;
      }
      cachedBot = { row: existing, ts: Date.now() };
      return existing;
    }

    const now = new Date();
    const [inserted] = await db
      .insert(users)
      .values({
        id: SYSTEM_BOT_ID,
        username: SYSTEM_BOT_USERNAME,
        displayName: SYSTEM_BOT_DISPLAY_NAME,
        roleTitle: `Оплата MC Premium · ${PREMIUM_PRICE_TEXT}`,
        bio: `Официальный бот оплаты подписки MC Premium (${PREMIUM_PRICE_TEXT}). После оплаты обязательно напишите «я оплатил(а)».`,
        statusEmoji: "💎",
        avatarColor: "#C8FF00",
        nameFont: "default",
        nameColor: null,
        status: "online",
        allowCalls: false,
        invitePrivacy: "link",
        isFounder: false,
        isPremium: true,
        isBot: true,
        isShadow: false,
        lastSeenAt: now,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) {
      cachedBot = { row: inserted, ts: Date.now() };
      return inserted;
    }

    const [retry] = await db
      .select()
      .from(users)
      .where(eq(users.username, SYSTEM_BOT_USERNAME))
      .limit(1);
    if (retry) cachedBot = { row: retry, ts: Date.now() };
    return retry ?? null;
  } catch {
    return null;
  }
}

export async function getSystemBotId(): Promise<string | null> {
  const bot = await ensureSystemBot(false);
  return bot?.id ?? null;
}

export async function ensureBotWelcomeMessage(
  conversationId: string,
  botId: string
): Promise<void> {
  const [firstMsg] = await db
    .select({ id: messages.id, senderId: messages.senderId, content: messages.content })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt))
    .limit(1);

  if (firstMsg) {
    // Auto-upgrade old welcome messages to the 199 ₽ payment-only version without commands
    if (
      firstMsg.senderId === botId &&
      firstMsg.content.includes("MC Premium") &&
      (!firstMsg.content.includes(PREMIUM_PRICE_TEXT) ||
        firstMsg.content.includes("Полезные команды") ||
        !firstMsg.content.includes(PREMIUM_PAYMENT_URL) ||
        !firstMsg.content.includes("20 неоновых"))
    ) {
      await db
        .update(messages)
        .set({ content: BOT_WELCOME_MESSAGE, updatedAt: new Date() })
        .where(eq(messages.id, firstMsg.id))
        .catch(() => {});
    }
    return;
  }

  const now = new Date();
  await db
    .insert(messages)
    .values({
      id: crypto.randomUUID(),
      conversationId,
      senderId: botId,
      kind: "text",
      content: BOT_WELCOME_MESSAGE,
      reactions: {},
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  await db
    .update(conversations)
    .set({ lastMessageAt: now })
    .where(eq(conversations.id, conversationId));
}

export async function findOrCreateDirectWithBot(
  userId: string,
  opts: { ensureWelcome?: boolean } = { ensureWelcome: true }
): Promise<string | null> {
  let bot = await ensureSystemBot(false);
  if (!bot || bot.id === userId) return null;

  const existing = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .where(
      and(
        eq(conversations.type, "direct"),
        inArray(conversationMembers.userId, [userId, bot.id])
      )
    )
    .groupBy(conversationMembers.conversationId)
    .having(sql`count(distinct ${conversationMembers.userId}) = 2`)
    .limit(1);

  if (existing[0]) {
    if (opts.ensureWelcome !== false) {
      await ensureBotWelcomeMessage(existing[0].conversationId, bot.id).catch(() => {});
    }
    return existing[0].conversationId;
  }

  bot = await ensureSystemBot(true);
  if (!bot) return null;

  const convId = crypto.randomUUID();
  const now = new Date();
  await db.insert(conversations).values({
    id: convId,
    type: "direct",
    title: SYSTEM_BOT_DISPLAY_NAME,
    description: bot.roleTitle,
    avatarColor: "#C8FF00",
    createdById: bot.id,
    lastMessageAt: now,
    createdAt: now,
  });

  await db.insert(conversationMembers).values([
    {
      id: crypto.randomUUID(),
      conversationId: convId,
      userId,
      role: "owner",
      isPinned: true,
      lastReadAt: new Date(now.getTime() - 500),
      joinedAt: now,
    },
    {
      id: crypto.randomUUID(),
      conversationId: convId,
      userId: bot.id,
      role: "member",
      isPinned: false,
      lastReadAt: now,
      joinedAt: now,
    },
  ]);

  if (opts.ensureWelcome !== false) {
    await ensureBotWelcomeMessage(convId, bot.id).catch(() => {});
  }

  return convId;
}

export async function sendPremiumGrantedBotMessage(
  targetUser: typeof users.$inferSelect
): Promise<void> {
  if (targetUser.isBot) return;
  const bot = await ensureSystemBot(true);
  if (!bot) return;
  const convId = await findOrCreateDirectWithBot(targetUser.id, { ensureWelcome: true });
  if (!convId) return;

  const now = new Date();
  const msgId = crypto.randomUUID();
  const content = [
    `[pe:party] [pe:neon_crown] **Поздравляем, ${stripFormattingTags(targetUser.displayName)}!**`,
    ``,
    `Оплата подтверждена — вам выдан **MC Premium** [pe:vip] [pe:neon_spark]`,
    ``,
    `Теперь вам открыты все привилегии:`,
    `[pe:camera] Публикация **историй (Stories)** — фото, видео и текст на 6–48 часов`,
    `[pe:neon_bolt] **100 анимированных премиум-эмодзи** (включая **20 неоновых**)`,
    `[pe:neon_star] **11 премиум-шрифтов**, цвет ника и анимированная подсветка (в **Настройки → Профиль**)`,
    `[pe:neon_fire] До **3 реакций** на любое сообщение, пост или историю`,
    `[pe:bolt] Эксклюзивные анимированные и неоновые стикеры **«Неон PRO»**`,
    `[pe:palette] **Цветной текст** в сообщениях и постах (12 оттенков)`,
    `[pe:magic] Быстрый перевод голосовых в текст (\`→A\`)`,
    ``,
    `[pe:neon_rocket] Спасибо за поддержку **MC: MadCompany**! [pe:check]`,
  ].join("\n");

  await db.insert(messages).values({
    id: msgId,
    conversationId: convId,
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
    .where(eq(conversations.id, convId));

  void sendPushToUsers([targetUser.id], {
    type: "message",
    title: "👑 MC Premium активирован!",
    body: "Поздравляем! Вам активирована подписка MC Premium.",
    tag: `mc-prem-${targetUser.id}`,
    url: `/?chat=${encodeURIComponent(convId)}&post=${encodeURIComponent(msgId)}`,
    conversationId: convId,
    messageId: msgId,
    requireInteraction: true,
  }).catch(() => {});
}

async function findOwnerUser(): Promise<typeof users.$inferSelect | null> {
  const [owner] = await db
    .select()
    .from(users)
    .where(eq(users.username, BOT_OWNER_USERNAME))
    .limit(1);
  return owner ?? null;
}

function isPaymentConfirmationText(text: string): boolean {
  const lower = text.toLowerCase();
  return /я\s*оплатил(?:а|\(а\))?|\bоплатил(?:а|\(а\))?\b/.test(lower);
}

/**
 * Payment-only bot responder — no slash commands.
 */
function buildBotReply(
  kind: string,
  content: string
): { reply: string; isPaymentClaim: boolean } {
  const trimmed = content.trim();

  if (isPaymentConfirmationText(trimmed)) {
    return {
      reply: `[pe:card] [pe:check] **Спасибо! Заявка на проверку оплаты (${PREMIUM_PRICE_TEXT}) принята!**\n\n[pe:neon_rocket] Владелец **@${BOT_OWNER_USERNAME}** уже получил уведомление. Если вы ещё не прикрепили скриншот/чек перевода — отправьте его сюда. После проверки **MC Premium** будет активирован на вашем аккаунте [pe:neon_crown]`,
      isPaymentClaim: true,
    };
  }

  if (kind === "image" || kind === "file") {
    return {
      reply: `[pe:check] **Файл (чек) получен и передан @${BOT_OWNER_USERNAME}!**\n\n[pe:neon_boom] **Важно:** если вы ещё не написали в этот чат **«я оплатил(а)»** — обязательно напишите, иначе **MC Premium** не будет активирован!`,
      isPaymentClaim: true,
    };
  }

  return {
    reply: `[pe:card] **Этот бот предназначен только для оплаты MC Premium (${PREMIUM_PRICE_TEXT}).**\n\nСсылка для оплаты: ${PREMIUM_PAYMENT_URL}\n\n> **Важно:** после оплаты обязательно напишите сюда **«я оплатил(а)»** (можно прикрепить чек). Если не написать, **MC Premium** не будет приобретён!`,
    isPaymentClaim: false,
  };
}

export async function handleIncomingBotMessage(params: {
  conversationId: string;
  sender: typeof users.$inferSelect;
  messageId: string;
  kind: string;
  content: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
}): Promise<void> {
  const { conversationId, sender, messageId, kind, content, attachmentUrl, attachmentName } =
    params;

  const bot = await ensureSystemBot(true);
  if (!bot || sender.id === bot.id) return;

  const detected = extractAnimatedReactionsFromText(content);
  const detectedEmojis = detected.map((d) => d.emoji);
  const isOwnerSending = sender.username.toLowerCase() === BOT_OWNER_USERNAME;

  if (!isOwnerSending) {
    await db.insert(botLogs).values({
      id: crypto.randomUUID(),
      conversationId,
      userId: sender.id,
      messageId,
      direction: "in",
      kind,
      content:
        content ||
        (kind === "image"
          ? "Фотография (чек)"
          : kind === "voice"
            ? "Голосовое сообщение"
            : attachmentName || kind),
      attachmentUrl: attachmentUrl ?? null,
      attachmentName: attachmentName ?? null,
      detectedReactions: detectedEmojis,
      isReadByOwner: false,
      createdAt: new Date(),
    });
  }

  if (sender.isBlockedFromBot && !isOwnerSending) {
    return;
  }

  const nowReply = new Date(Date.now() + 180);
  const { reply: replyText, isPaymentClaim } = buildBotReply(kind, content);
  const botMsgId = crypto.randomUUID();

  if (!isOwnerSending) {
    await db.insert(messages).values({
      id: botMsgId,
      conversationId,
      senderId: bot.id,
      kind: "text",
      content: replyText,
      reactions: {},
      createdAt: nowReply,
      updatedAt: nowReply,
    });

    await db
      .update(conversations)
      .set({ lastMessageAt: nowReply })
      .where(eq(conversations.id, conversationId));

    await db.insert(botLogs).values({
      id: crypto.randomUUID(),
      conversationId,
      userId: sender.id,
      messageId: botMsgId,
      direction: "out",
      kind: "text",
      content: replyText,
      detectedReactions: [],
      isReadByOwner: true,
      createdAt: nowReply,
    });

    const owner = await findOwnerUser();
    if (owner && !owner.isShadow) {
      const cleanName = stripFormattingTags(sender.displayName);
      const previewText =
        stripFormattingTags(content, true) ||
        (kind === "image"
          ? "📷 Фотография (чек оплаты)"
          : kind === "voice"
            ? "🎙️ Голосовое сообщение"
            : kind === "gif"
              ? "🎞️ GIF-анимация"
              : kind === "sticker"
                ? `✨ Стикер ${content}`
                : attachmentName
                  ? `📎 ${attachmentName}`
                  : "Сообщение");

      const ownerConvId = await findOrCreateDirectWithBot(owner.id, { ensureWelcome: true });
      if (ownerConvId) {
        const fwdAt = new Date(Date.now() + 260);
        const header = isPaymentClaim
          ? `[pe:card] [pe:neon_crown] **ЗАЯВКА НА ОПЛАТУ PREMIUM (${PREMIUM_PRICE_TEXT})** от **${cleanName}** (@${sender.username}):`
          : `[pe:neon_bolt] **Сообщение в MC PREMIUM** от **${cleanName}** (@${sender.username}):`;
        await db.insert(messages).values({
          id: crypto.randomUUID(),
          conversationId: ownerConvId,
          senderId: bot.id,
          kind: "text",
          content: `${header}\n> ${previewText}`,
          attachmentUrl: kind === "image" || kind === "file" ? attachmentUrl ?? null : null,
          attachmentName: kind === "image" || kind === "file" ? attachmentName ?? null : null,
          reactions: {},
          createdAt: fwdAt,
          updatedAt: fwdAt,
        });
        await db
          .update(conversations)
          .set({ lastMessageAt: fwdAt })
          .where(eq(conversations.id, ownerConvId));
      }

      void sendPushToUsers([owner.id], {
        type: "bot",
        title: isPaymentClaim
          ? `💳 Оплата 199 ₽ · ${cleanName} (@${sender.username})`
          : `💎 MC PREMIUM · ${cleanName} (@${sender.username})`,
        body: previewText.slice(0, 180),
        tag: `mc-bot-${conversationId}`,
        url: `/?panel=bot&thread=${encodeURIComponent(conversationId)}`,
        conversationId,
        requireInteraction: isPaymentClaim,
      }).catch(() => {});
    }
  }
}

export async function handleBotMessageReaction(params: {
  conversationId: string;
  messageId: string;
  user: typeof users.$inferSelect;
  emoji: string;
  added: boolean;
}): Promise<void> {
  const { conversationId, messageId, user, emoji, added } = params;
  if (!added || user.username.toLowerCase() === BOT_OWNER_USERNAME) return;

  const pe = parsePremiumReaction(emoji);
  const rx = !pe ? findAnimatedReaction(emoji) : null;
  const label = pe
    ? `${pe.fallback} (Премиум: ${pe.label})`
    : rx
      ? `${rx.emoji} (${rx.label}, #${ANIMATED_REACTIONS.indexOf(rx) + 1}/${ANIMATED_REACTIONS_COUNT})`
      : emoji;

  await db
    .insert(botLogs)
    .values({
      id: crypto.randomUUID(),
      conversationId,
      userId: user.id,
      messageId,
      direction: "reaction",
      kind: "reaction",
      content: `Поставил(а) реакцию ${label}`,
      detectedReactions: [pe ? `pe:${pe.id}` : rx ? rx.emoji : emoji],
      isReadByOwner: false,
      createdAt: new Date(),
    })
    .catch(() => {});
}

export async function isConversationWithBot(conversationId: string): Promise<boolean> {
  const botId = await getSystemBotId();
  if (!botId) return false;
  const [mem] = await db
    .select({ id: conversationMembers.id })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, botId)
      )
    )
    .limit(1);
  return Boolean(mem);
}
