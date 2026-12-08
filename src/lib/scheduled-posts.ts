import crypto from "crypto";
import { and, eq, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  conversationMembers,
  conversations,
  messages,
  scheduledPosts,
} from "@/db/schema";
import { sendPushToUsers } from "@/lib/push";
import { stripFormattingTags } from "@/lib/text-format";

const globalForScheduled = globalThis as typeof globalThis & {
  __mcScheduledLastCheckMs?: number;
  __mcScheduledRunning?: boolean;
  __mcScheduledTimer?: ReturnType<typeof setInterval>;
};

export async function publishSingleScheduledPost(
  scheduledId: string
): Promise<string | null> {
  const now = new Date();
  // Atomic claim ensures post is never published twice across concurrent ticks
  const [claimed] = await db
    .update(scheduledPosts)
    .set({ status: "published" })
    .where(and(eq(scheduledPosts.id, scheduledId), eq(scheduledPosts.status, "pending")))
    .returning();

  if (!claimed) return null;

  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, claimed.conversationId))
    .limit(1);

  if (!conv) return null;

  const msgId = crypto.randomUUID();
  const kind =
    claimed.kind === "image" || claimed.kind === "file" ? claimed.kind : "text";

  await db.insert(messages).values({
    id: msgId,
    conversationId: claimed.conversationId,
    senderId: claimed.senderId,
    kind,
    content: claimed.content,
    attachmentUrl: claimed.attachmentUrl,
    attachmentName: claimed.attachmentName,
    attachmentMime: claimed.attachmentMime,
    attachmentSize: claimed.attachmentSize,
    reactions: {},
    viewsCount: conv.type === "channel" ? 1 : 0,
    createdAt: now,
    updatedAt: now,
  });

  await Promise.all([
    db
      .update(scheduledPosts)
      .set({ publishedMessageId: msgId })
      .where(eq(scheduledPosts.id, claimed.id)),
    db
      .update(conversations)
      .set({ lastMessageAt: now })
      .where(eq(conversations.id, claimed.conversationId)),
  ]);

  // Notify unmuted channel subscribers
  const memberRows = await db
    .select({
      userId: conversationMembers.userId,
      isMuted: conversationMembers.isMuted,
    })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, claimed.conversationId),
        ne(conversationMembers.userId, claimed.senderId)
      )
    );

  const recipients = memberRows.filter((m) => !m.isMuted).map((m) => m.userId);
  if (recipients.length > 0) {
    const cleanTitle = stripFormattingTags(conv.title || "Канал");
    const cleanText = stripFormattingTags(claimed.content, true);
    const bodyText =
      kind === "image"
        ? cleanText
          ? `📷 ${cleanText}`
          : "📷 Фотография"
        : kind === "file"
          ? `📎 ${claimed.attachmentName || "Файл"}`
          : cleanText || "Новая публикация";

    void sendPushToUsers(recipients, {
      type: "message",
      title: `📢 ${cleanTitle}`,
      body: bodyText.slice(0, 180),
      tag: `mc-msg-${conv.id}`,
      url: `/?chat=${encodeURIComponent(conv.id)}&post=${encodeURIComponent(msgId)}`,
      conversationId: conv.id,
      messageId: msgId,
    }).catch(() => {});
  }

  return msgId;
}

export async function publishDueScheduledPosts(force = false): Promise<number> {
  const nowMs = Date.now();
  if (globalForScheduled.__mcScheduledRunning) return 0;
  if (
    !force &&
    globalForScheduled.__mcScheduledLastCheckMs &&
    nowMs - globalForScheduled.__mcScheduledLastCheckMs < 4000
  ) {
    return 0;
  }

  globalForScheduled.__mcScheduledRunning = true;
  globalForScheduled.__mcScheduledLastCheckMs = nowMs;

  let published = 0;
  try {
    const dueRows = await db
      .select({ id: scheduledPosts.id })
      .from(scheduledPosts)
      .where(
        and(eq(scheduledPosts.status, "pending"), lte(scheduledPosts.scheduledAt, new Date()))
      )
      .limit(30);

    for (const row of dueRows) {
      const msgId = await publishSingleScheduledPost(row.id).catch((err) => {
        console.error("publishSingleScheduledPost error:", err);
        return null;
      });
      if (msgId) published++;
    }
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== "42P01") {
      console.error("publishDueScheduledPosts error:", err);
    }
  } finally {
    globalForScheduled.__mcScheduledRunning = false;
  }
  return published;
}

export function ensureScheduledPostsScheduler(): void {
  if (globalForScheduled.__mcScheduledTimer) return;
  globalForScheduled.__mcScheduledTimer = setInterval(() => {
    void publishDueScheduledPosts(true);
  }, 10_000);
  if (typeof globalForScheduled.__mcScheduledTimer.unref === "function") {
    globalForScheduled.__mcScheduledTimer.unref();
  }
}
