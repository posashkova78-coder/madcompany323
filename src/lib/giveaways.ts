import crypto from "crypto";
import { and, eq, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  conversationMembers,
  conversations,
  giveawayParticipants,
  giveaways,
  messages,
  users,
} from "@/db/schema";
import { serializeUser } from "@/lib/auth";
import { sendPushToUsers } from "@/lib/push";
import { stripFormattingTags } from "@/lib/text-format";
import type { GiveawayDTO, GiveawayWinnerDTO, PublicUser } from "@/lib/types";

export function buildGiveawayDTO(
  row: typeof giveaways.$inferSelect,
  participantRows: Array<typeof giveawayParticipants.$inferSelect>,
  userMap: Map<string, PublicUser>,
  currentUserId: string
): GiveawayDTO {
  const isParticipating = participantRows.some((p) => p.userId === currentUserId);
  const winners: GiveawayWinnerDTO[] = (row.winnerIds ?? [])
    .map((id) => userMap.get(id))
    .filter((u): u is PublicUser => Boolean(u))
    .map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      avatarColor: u.avatarColor,
      nameFont: u.nameFont,
      nameColor: u.nameColor,
      isPremium: u.isPremium,
    }));

  return {
    id: row.id,
    messageId: row.messageId,
    conversationId: row.conversationId,
    conditions: row.conditions,
    imageUrl: row.imageUrl ?? null,
    winnersCount: row.winnersCount,
    endsAt: new Date(row.endsAt).toISOString(),
    endsAtLabel: row.endsAtLabel,
    status: row.status === "completed" ? "completed" : "active",
    participantsCount: participantRows.length,
    isParticipating,
    winners,
    resultMessageId: row.resultMessageId ?? null,
    completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
  };
}

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

const globalForGiveaways = globalThis as typeof globalThis & {
  __mcGiveawayLastCheckMs?: number;
  __mcGiveawayRunning?: boolean;
  __mcGiveawayTimer?: ReturnType<typeof setInterval>;
};

export async function finalizeSingleGiveaway(giveawayId: string): Promise<boolean> {
  const now = new Date();
  // Atomic claim: prevents double-draw under concurrent requests
  const [claimed] = await db
    .update(giveaways)
    .set({ status: "completed", completedAt: now })
    .where(and(eq(giveaways.id, giveawayId), eq(giveaways.status, "active")))
    .returning();

  if (!claimed) return false;

  const participantRows = await db
    .select()
    .from(giveawayParticipants)
    .where(eq(giveawayParticipants.giveawayId, claimed.id));

  const memberRows = await db
    .select({
      userId: conversationMembers.userId,
      isMuted: conversationMembers.isMuted,
    })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, claimed.conversationId));

  const activeSubscriberSet = new Set(memberRows.map((m) => m.userId));

  // Only keep participants who still have an active subscription to this channel
  const eligibleIds = Array.from(
    new Set(
      participantRows
        .map((p) => p.userId)
        .filter((uid) => activeSubscriberSet.has(uid))
    )
  );

  const shuffled = cryptoShuffle(eligibleIds);
  const selectedIds = shuffled.slice(0, Math.max(1, claimed.winnersCount));

  let winnerUsers: Array<typeof users.$inferSelect> = [];
  if (selectedIds.length > 0) {
    winnerUsers = await db
      .select()
      .from(users)
      .where(inArray(users.id, selectedIds));
  }
  const winnerById = new Map(winnerUsers.map((u) => [u.id, u]));
  const orderedWinners = selectedIds
    .map((id) => winnerById.get(id))
    .filter((u): u is typeof users.$inferSelect => Boolean(u));

  const [conv] = await db
    .select({ title: conversations.title })
    .from(conversations)
    .where(eq(conversations.id, claimed.conversationId))
    .limit(1);

  const channelTitle = stripFormattingTags(conv?.title ?? "Канал");
  const resultText =
    orderedWinners.length > 0
      ? [
          `🎉 **Итоги розыгрыша подведены!**`,
          `Участников с активной подпиской: **${eligibleIds.length}**`,
          ``,
          `🏆 **Победител${orderedWinners.length === 1 ? "ь" : "и"}:**`,
          ...orderedWinners.map(
            (w, i) => `${i + 1}. **${stripFormattingTags(w.displayName)}** (@${w.username})`
          ),
          ``,
          `Поздравляем! Выбор выполнен автоматически рандомайзером MC.`,
        ].join("\n")
      : [
          `🎁 **Розыгрыш завершён**`,
          `К моменту подведения итогов (${claimed.endsAtLabel}) не оказалось участников с активной подпиской на канал.`,
        ].join("\n");

  const resultMsgId = crypto.randomUUID();
  await db.insert(messages).values({
    id: resultMsgId,
    conversationId: claimed.conversationId,
    senderId: claimed.createdById,
    kind: "text",
    content: resultText,
    replyToId: claimed.messageId,
    reactions: {},
    viewsCount: 1,
    createdAt: now,
    updatedAt: now,
  });

  await db
    .update(giveaways)
    .set({
      winnerIds: orderedWinners.map((w) => w.id),
      resultMessageId: resultMsgId,
      completedAt: now,
    })
    .where(eq(giveaways.id, claimed.id));

  await db
    .update(conversations)
    .set({ lastMessageAt: now })
    .where(eq(conversations.id, claimed.conversationId));

  // Send background push notifications to winners and unmuted channel subscribers
  if (orderedWinners.length > 0) {
    void sendPushToUsers(
      orderedWinners.map((w) => w.id),
      {
        type: "giveaway",
        title: `🏆 Победа в розыгрыше — ${channelTitle}`,
        body: "Поздравляем! Вы стали победителем розыгрыша. Откройте канал, чтобы увидеть итоги.",
        tag: `mc-gw-win-${claimed.id}`,
        url: `/?chat=${encodeURIComponent(claimed.conversationId)}&post=${encodeURIComponent(resultMsgId)}`,
        conversationId: claimed.conversationId,
        messageId: resultMsgId,
        requireInteraction: true,
      }
    ).catch(() => {});
  }

  const winnerSet = new Set(orderedWinners.map((w) => w.id));
  const otherSubscribers = memberRows
    .filter((m) => !m.isMuted && !winnerSet.has(m.userId))
    .map((m) => m.userId);

  if (otherSubscribers.length > 0) {
    void sendPushToUsers(otherSubscribers, {
      type: "giveaway",
      title: `🎉 Итоги розыгрыша · ${channelTitle}`,
      body:
        orderedWinners.length > 0
          ? `Победители: ${orderedWinners.map((w) => `@${w.username}`).join(", ")}`
          : "Розыгрыш завершён — откройте канал для просмотра итогов.",
      tag: `mc-gw-${claimed.id}`,
      url: `/?chat=${encodeURIComponent(claimed.conversationId)}&post=${encodeURIComponent(resultMsgId)}`,
      conversationId: claimed.conversationId,
      messageId: resultMsgId,
    }).catch(() => {});
  }

  return true;
}

export async function finalizeDueGiveaways(force = false): Promise<number> {
  const nowMs = Date.now();
  if (globalForGiveaways.__mcGiveawayRunning) return 0;
  if (!force && globalForGiveaways.__mcGiveawayLastCheckMs && nowMs - globalForGiveaways.__mcGiveawayLastCheckMs < 4000) {
    return 0;
  }
  globalForGiveaways.__mcGiveawayRunning = true;
  globalForGiveaways.__mcGiveawayLastCheckMs = nowMs;

  let finalized = 0;
  try {
    const dueRows = await db
      .select({ id: giveaways.id })
      .from(giveaways)
      .where(and(eq(giveaways.status, "active"), lte(giveaways.endsAt, new Date())))
      .limit(25);

    for (const row of dueRows) {
      const ok = await finalizeSingleGiveaway(row.id).catch((err) => {
        console.error("finalizeSingleGiveaway error:", err);
        return false;
      });
      if (ok) finalized++;
    }
  } catch (err) {
    // Ignore errors before tables are pushed during early bootstrap
    const code = (err as { code?: string })?.code;
    if (code !== "42P01") {
      console.error("finalizeDueGiveaways error:", err);
    }
  } finally {
    globalForGiveaways.__mcGiveawayRunning = false;
  }
  return finalized;
}

export async function getGiveawayDTOByMessageId(
  messageId: string,
  currentUserId: string
): Promise<GiveawayDTO | null> {
  const [row] = await db
    .select()
    .from(giveaways)
    .where(eq(giveaways.messageId, messageId))
    .limit(1);
  if (!row) return null;

  const parts = await db
    .select()
    .from(giveawayParticipants)
    .where(eq(giveawayParticipants.giveawayId, row.id));

  const userMap = new Map<string, PublicUser>();
  const winnerIds = row.winnerIds ?? [];
  if (winnerIds.length > 0) {
    const uRows = await db.select().from(users).where(inArray(users.id, winnerIds));
    for (const u of uRows) userMap.set(u.id, serializeUser(u));
  }

  return buildGiveawayDTO(row, parts, userMap, currentUserId);
}

export function ensureGiveawayScheduler(): void {
  if (globalForGiveaways.__mcGiveawayTimer) return;
  globalForGiveaways.__mcGiveawayTimer = setInterval(() => {
    void finalizeDueGiveaways(true);
  }, 15_000);
  if (typeof globalForGiveaways.__mcGiveawayTimer.unref === "function") {
    globalForGiveaways.__mcGiveawayTimer.unref();
  }
}
