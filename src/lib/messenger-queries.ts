import crypto from "crypto";
import { and, desc, eq, inArray, lt, ne, or, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  calls,
  conversationMembers,
  conversations,
  giveawayParticipants,
  giveaways,
  messageComments,
  messages,
  messageViews,
  polls,
  pollVotes,
  userBlocks,
  users,
} from "@/db/schema";
import { isUserPremiumActive, serializeUser } from "@/lib/auth";
import { ensureBotWelcomeMessage, findOrCreateDirectWithBot, SYSTEM_BOT_USERNAME } from "@/lib/bot";
import { buildGiveawayDTO, finalizeDueGiveaways } from "@/lib/giveaways";
import { publishDueScheduledPosts } from "@/lib/scheduled-posts";
import type {
  CallDTO,
  CallStatus,
  CallType,
  ConversationDTO,
  ConversationMemberDTO,
  ConversationType,
  DiscoverChannelDTO,
  LastMessageDTO,
  MemberRole,
  MessageDTO,
  MessageKind,
  PinnedMessageDTO,
  PollDTO,
  PollVoterDTO,
  PublicUser,
} from "@/lib/types";

export function isHiddenChannelSystemMessage(msg: {
  kind: string;
  content: string;
}): boolean {
  return msg.kind === "system";
}

export async function getBlockStatus(
  userA: string,
  userB: string
): Promise<{ blockedByA: boolean; blockedByB: boolean }> {
  if (!userA || !userB || userA === userB) {
    return { blockedByA: false, blockedByB: false };
  }
  const rows = await db
    .select()
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, userA), eq(userBlocks.blockedId, userB)),
        and(eq(userBlocks.blockerId, userB), eq(userBlocks.blockedId, userA))
      )
    );

  return {
    blockedByA: rows.some((r) => r.blockerId === userA && r.blockedId === userB),
    blockedByB: rows.some((r) => r.blockerId === userB && r.blockedId === userA),
  };
}

export async function ensureSavedConversation(userId: string): Promise<string> {
  const existing = await db
    .select({ id: conversations.id })
    .from(conversations)
    .innerJoin(
      conversationMembers,
      eq(conversationMembers.conversationId, conversations.id)
    )
    .where(
      and(eq(conversations.type, "saved"), eq(conversationMembers.userId, userId))
    )
    .limit(1);

  if (existing.length > 0) return existing[0].id;

  const convId = crypto.randomUUID();
  const now = new Date();
  await db.insert(conversations).values({
    id: convId,
    type: "saved",
    title: "Избранное",
    description: "Личное облако · заметки, фото и файлы",
    avatarColor: "#C8FF00",
    createdById: userId,
    lastMessageAt: now,
    createdAt: now,
  });

  await db.insert(conversationMembers).values({
    id: crypto.randomUUID(),
    conversationId: convId,
    userId,
    role: "owner",
    isPinned: false,
    isMuted: false,
    lastReadAt: now,
    joinedAt: now,
  });

  return convId;
}

export async function findDirectConversation(
  userA: string,
  userB: string
): Promise<string | null> {
  const rows = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .where(
      and(
        eq(conversations.type, "direct"),
        inArray(conversationMembers.userId, [userA, userB])
      )
    )
    .groupBy(conversationMembers.conversationId)
    .having(sql`count(distinct ${conversationMembers.userId}) = 2`)
    .limit(1);

  return rows[0]?.conversationId ?? null;
}

/**
 * Returns ONLY users with whom the current user already had a direct conversation
 * (preserves user privacy so strangers are never exposed in chat/group/channel creation).
 */
export async function getDirectChatPeers(userId: string): Promise<PublicUser[]> {
  const res = await pool.query<{ id: string }>(
    `SELECT DISTINCT cm2.user_id AS id
     FROM conversation_members cm1
     JOIN conversations c ON c.id = cm1.conversation_id AND c.type = 'direct'
     JOIN conversation_members cm2 ON cm2.conversation_id = cm1.conversation_id AND cm2.user_id <> $1
     WHERE cm1.user_id = $1`,
    [userId]
  );

  const peerIds = res.rows.map((r) => r.id);
  if (peerIds.length === 0) return [];

  const rows = await db
    .select()
    .from(users)
    .where(inArray(users.id, peerIds))
    .orderBy(desc(users.isBot), desc(users.lastSeenAt));

  return rows.map(serializeUser);
}

/**
 * High-speed conversation loader using SQL DISTINCT ON (1 last msg per chat)
 * and SQL GROUP BY for unread counts — avoids scanning all historical messages!
 */
export async function getUserConversations(
  userId: string,
  opts: { ensureDefaults?: boolean } = {}
): Promise<ConversationDTO[]> {
  // Non-blocking throttled checks for giveaways and scheduled channel posts
  void finalizeDueGiveaways(false).catch(() => {});
  void publishDueScheduledPosts(false).catch(() => {});

  let myMemberships = await db
    .select({
      member: conversationMembers,
      conv: conversations,
    })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .where(eq(conversationMembers.userId, userId));

  // Fast check: load members + block statuses
  let convIds = myMemberships.map((m) => m.conv.id);

  let allMembersRows =
    convIds.length > 0
      ? await db
          .select({
            member: conversationMembers,
            user: users,
          })
          .from(conversationMembers)
          .innerJoin(users, eq(users.id, conversationMembers.userId))
          .where(inArray(conversationMembers.conversationId, convIds))
      : [];

  // Guarantee the official bot DM (@mc_bot) and Saved Messages always exist
  const hasBotDm = allMembersRows.some(
    (r) =>
      r.user.id !== userId &&
      (r.user.isBot || r.user.username === SYSTEM_BOT_USERNAME) &&
      myMemberships.some(
        (m) => m.conv.id === r.member.conversationId && m.conv.type === "direct"
      )
  );
  const hasSaved = myMemberships.some((m) => m.conv.type === "saved");

  if (opts.ensureDefaults !== false && (!hasBotDm || !hasSaved)) {
    const tasks: Promise<unknown>[] = [];
    if (!hasBotDm) tasks.push(findOrCreateDirectWithBot(userId, { ensureWelcome: true }));
    if (!hasSaved) tasks.push(ensureSavedConversation(userId));
    await Promise.all(tasks);

    myMemberships = await db
      .select({
        member: conversationMembers,
        conv: conversations,
      })
      .from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(eq(conversationMembers.userId, userId));

    convIds = myMemberships.map((m) => m.conv.id);
    allMembersRows =
      convIds.length > 0
        ? await db
            .select({
              member: conversationMembers,
              user: users,
            })
            .from(conversationMembers)
            .innerJoin(users, eq(users.id, conversationMembers.userId))
            .where(inArray(conversationMembers.conversationId, convIds))
        : [];
  }

  if (myMemberships.length === 0) return [];

  const pinnedIds = myMemberships
    .map((m) => m.conv.pinnedMessageId)
    .filter((id): id is string => Boolean(id));

  // Execute latest-message, unread-count, blocks, and pinned-message queries in parallel!
  const [latestRes, unreadRes, blockRows, pinnedRows] = await Promise.all([
    pool.query<{
      conversation_id: string;
      id: string;
      kind: string;
      content: string;
      sender_id: string;
      sender_name: string;
      created_at: Date | string;
      attachment_name: string | null;
    }>(
      `SELECT DISTINCT ON (m.conversation_id)
         m.conversation_id,
         m.id,
         m.kind,
         m.content,
         m.sender_id,
         u.display_name AS sender_name,
         m.created_at,
         m.attachment_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.conversation_id = ANY($1::text[])
         AND NOT (c.type = 'channel' AND m.kind = 'system')
       ORDER BY m.conversation_id, m.created_at DESC`,
      [convIds]
    ),
    pool.query<{ conversation_id: string; unread: number }>(
      `SELECT m.conversation_id, COUNT(*)::int AS unread
       FROM messages m
       JOIN conversation_members cm
         ON cm.conversation_id = m.conversation_id AND cm.user_id = $2
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.conversation_id = ANY($1::text[])
         AND c.type <> 'saved'
         AND m.sender_id <> $2
         AND m.created_at > cm.last_read_at
         AND NOT (c.type = 'channel' AND m.kind = 'system')
       GROUP BY m.conversation_id`,
      [convIds, userId]
    ),
    db
      .select()
      .from(userBlocks)
      .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId))),
    pinnedIds.length > 0
      ? db
          .select({
            msg: messages,
            senderName: users.displayName,
          })
          .from(messages)
          .innerJoin(users, eq(users.id, messages.senderId))
          .where(inArray(messages.id, pinnedIds))
      : Promise.resolve([]),
  ]);

  const blockedByMeSet = new Set<string>();
  const blockedMeSet = new Set<string>();
  for (const b of blockRows) {
    if (b.blockerId === userId) blockedByMeSet.add(b.blockedId);
    if (b.blockedId === userId) blockedMeSet.add(b.blockerId);
  }

  const membersByConv = new Map<
    string,
    Array<{
      member: typeof conversationMembers.$inferSelect;
      user: typeof users.$inferSelect;
      pub: PublicUser;
    }>
  >();

  for (const row of allMembersRows) {
    const pub = serializeUser(row.user);
    const arr = membersByConv.get(row.member.conversationId) ?? [];
    arr.push({ member: row.member, user: row.user, pub });
    membersByConv.set(row.member.conversationId, arr);
  }

  const lastMsgByConv = new Map<string, LastMessageDTO>();
  for (const row of latestRes.rows) {
    lastMsgByConv.set(row.conversation_id, {
      id: row.id,
      kind: row.kind as MessageKind,
      content: row.content,
      senderId: row.sender_id,
      senderName: row.sender_name,
      createdAt: new Date(row.created_at).toISOString(),
      attachmentName: row.attachment_name,
    });
  }

  // Ensure existing bot DM always has its welcome message if empty
  for (const { conv } of myMemberships) {
    if (conv.type !== "direct") continue;
    const cm = membersByConv.get(conv.id) ?? [];
    const botPeer = cm.find((m) => m.user.id !== userId && m.user.isBot);
    const existingBotLast = lastMsgByConv.get(conv.id);
    if (
      botPeer &&
      (!existingBotLast ||
        (existingBotLast.senderId === botPeer.user.id &&
          existingBotLast.content.includes("MC Premium") &&
          (!existingBotLast.content.includes("199 рублей") ||
            existingBotLast.content.includes("Полезные команды") ||
            !existingBotLast.content.includes("20 неоновых")) &&
          !existingBotLast.content.includes("Поздравляем")))
    ) {
      await ensureBotWelcomeMessage(conv.id, botPeer.user.id).catch(() => {});
      const [first] = await db
        .select()
        .from(messages)
        .where(eq(messages.conversationId, conv.id))
        .orderBy(desc(messages.createdAt))
        .limit(1);
      if (first) {
        lastMsgByConv.set(conv.id, {
          id: first.id,
          kind: first.kind as MessageKind,
          content: first.content,
          senderId: first.senderId,
          senderName: botPeer.user.displayName,
          createdAt: new Date(first.createdAt).toISOString(),
          attachmentName: first.attachmentName,
        });
      }
    }
  }

  const unreadByConv = new Map<string, number>();
  for (const row of unreadRes.rows) {
    unreadByConv.set(row.conversation_id, Number(row.unread ?? 0));
  }

  const pinnedById = new Map<string, PinnedMessageDTO>();
  for (const r of pinnedRows) {
    pinnedById.set(r.msg.id, {
      id: r.msg.id,
      kind: r.msg.kind as MessageKind,
      content: r.msg.content,
      senderName: r.senderName,
      attachmentName: r.msg.attachmentName,
    });
  }

  const nowMs = Date.now();
  const result: ConversationDTO[] = myMemberships.map(({ member, conv }) => {
    const convMembers = membersByConv.get(conv.id) ?? [];
    const memberDTOs: ConversationMemberDTO[] = convMembers.map((cm) => ({
      userId: cm.pub.id,
      role: cm.member.role as MemberRole,
      displayName: cm.pub.displayName,
      username: cm.pub.username,
      avatarUrl: cm.pub.avatarUrl,
      avatarColor: cm.pub.avatarColor,
      nameFont: cm.pub.nameFont,
      nameColor: cm.pub.nameColor,
      isPremium: cm.pub.isPremium,
      isBot: cm.pub.isBot,
      status: cm.pub.status,
      statusEmoji: cm.pub.statusEmoji,
      roleTitle: cm.pub.roleTitle,
      lastSeenAt: cm.pub.lastSeenAt,
      isOnline: cm.pub.isOnline,
    }));

    const typingUsers = convMembers
      .filter(
        (cm) =>
          cm.member.userId !== userId &&
          cm.member.typingUntil &&
          new Date(cm.member.typingUntil).getTime() > nowMs
      )
      .map((cm) => cm.pub.displayName);

    let peerUser: PublicUser | null = null;
    if (conv.type === "direct") {
      const peer = convMembers.find((cm) => cm.member.userId !== userId);
      peerUser = peer?.pub ?? null;
    }

    const isBlockedByMe = peerUser ? blockedByMeSet.has(peerUser.id) : false;
    const isBlockedByPeer = peerUser ? blockedMeSet.has(peerUser.id) : false;

    const lastMessage = lastMsgByConv.get(conv.id) ?? null;
    const pinnedMessage = conv.pinnedMessageId
      ? pinnedById.get(conv.pinnedMessageId) ?? null
      : null;

    const effectiveTitle =
      conv.type === "saved"
        ? "Избранное"
        : conv.type === "direct" && peerUser
          ? peerUser.displayName
          : conv.title || "Чат";

    const effectiveAvatarUrl =
      conv.type === "direct" && peerUser ? peerUser.avatarUrl : conv.avatarUrl;
    const effectiveAvatarColor =
      conv.type === "direct" && peerUser
        ? peerUser.avatarColor
        : conv.avatarColor || "#C8FF00";

    const effectiveMemberCount = Math.max(
      memberDTOs.length,
      conv.legacyMemberCount ?? 0
    );

    const isOfficialBot = conv.type === "direct" && Boolean(peerUser?.isBot);

    return {
      id: conv.id,
      type: conv.type as ConversationType,
      title: effectiveTitle,
      description: conv.description ?? "",
      avatarUrl: effectiveAvatarUrl ?? null,
      avatarColor: effectiveAvatarColor,
      inviteSlug: conv.inviteSlug ?? null,
      myRole: member.role as MemberRole,
      isPinned: isOfficialBot ? true : member.isPinned,
      isMuted: member.isMuted,
      isBlockedByMe,
      isBlockedByPeer,
      unreadCount: conv.type === "saved" ? 0 : unreadByConv.get(conv.id) ?? 0,
      memberCount: effectiveMemberCount,
      members: memberDTOs,
      peerUser,
      lastMessage,
      lastMessageAt: lastMessage
        ? lastMessage.createdAt
        : new Date(conv.lastMessageAt).toISOString(),
      pinnedMessageId: pinnedMessage ? pinnedMessage.id : null,
      pinnedMessage,
      typingUsers,
      createdAt: new Date(conv.createdAt).toISOString(),
    };
  });

  // Always keep official bot (@mc_bot) at the VERY TOP, followed by Saved, then pinned, then newest
  result.sort((a, b) => {
    const aBot = a.type === "direct" && Boolean(a.peerUser?.isBot);
    const bBot = b.type === "direct" && Boolean(b.peerUser?.isBot);
    if (aBot !== bBot) return aBot ? -1 : 1;
    if (a.type === "saved" && b.type !== "saved") return -1;
    if (b.type === "saved" && a.type !== "saved") return 1;
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
  });

  return result;
}

export async function getDiscoverableChannels(
  userId: string,
  query = ""
): Promise<DiscoverChannelDTO[]> {
  const res = await pool.query<{
    id: string;
    title: string;
    description: string;
    avatar_url: string | null;
    avatar_color: string;
    invite_slug: string | null;
    legacy_member_count: number | null;
    member_count: number;
    is_member: boolean;
  }>(
    `SELECT
       c.id,
       c.title,
       c.description,
       c.avatar_url,
       c.avatar_color,
       c.invite_slug,
       c.legacy_member_count,
       COUNT(cm.id)::int AS member_count,
       BOOL_OR(cm.user_id = $1) AS is_member
     FROM conversations c
     LEFT JOIN conversation_members cm ON cm.conversation_id = c.id
     WHERE c.type = 'channel'
     GROUP BY c.id
     ORDER BY c.last_message_at DESC
     LIMIT 100`,
    [userId]
  );

  const q = query.trim().replace(/^@+/, "").toLowerCase();
  return res.rows
    .filter((c) => {
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q) ||
        (c.invite_slug ?? "").toLowerCase().includes(q)
      );
    })
    .map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description ?? "",
      avatarUrl: c.avatar_url ?? null,
      avatarColor: c.avatar_color || "#C8FF00",
      memberCount: Math.max(Number(c.member_count ?? 0), Number(c.legacy_member_count ?? 0)),
      isMember: Boolean(c.is_member),
      inviteSlug: c.invite_slug ?? null,
    }));
}

export function buildPollDTO(
  pollRow: typeof polls.$inferSelect,
  voteRows: Array<typeof pollVotes.$inferSelect>,
  userMap: Map<string, PublicUser>,
  currentUserId: string
): PollDTO {
  const votesByOption = new Map<string, string[]>();
  const voterSet = new Set<string>();
  const myVotes: string[] = [];

  for (const v of voteRows) {
    const arr = votesByOption.get(v.optionId) ?? [];
    arr.push(v.userId);
    votesByOption.set(v.optionId, arr);
    voterSet.add(v.userId);
    if (v.userId === currentUserId) {
      myVotes.push(v.optionId);
    }
  }

  const legacyCounts = pollRow.legacyVoteCounts ?? null;
  let totalVotes = 0;
  const rawCounts = pollRow.options.map((opt) => {
    const localCount = (votesByOption.get(opt.id) ?? []).length;
    const legCount = legacyCounts ? Number(legacyCounts[opt.id] ?? 0) : 0;
    const count = Math.max(localCount, legCount);
    totalVotes += count;
    return { opt, count };
  });

  const totalVoters = Math.max(
    voterSet.size,
    pollRow.legacyTotalVoters ?? 0,
    pollRow.allowMultiple ? 0 : totalVotes
  );

  const denom = pollRow.allowMultiple
    ? Math.max(1, totalVoters || totalVotes)
    : Math.max(1, totalVotes);

  const options = rawCounts.map(({ opt, count }) => {
    const voterIds = votesByOption.get(opt.id) ?? [];
    const voters: PollVoterDTO[] = pollRow.isAnonymous
      ? []
      : voterIds
          .map((uid) => userMap.get(uid))
          .filter((u): u is PublicUser => Boolean(u))
          .map((u) => ({
            id: u.id,
            displayName: u.displayName,
            avatarUrl: u.avatarUrl,
            avatarColor: u.avatarColor,
          }));
    const percentage =
      totalVotes === 0 ? 0 : Math.min(100, Math.round((count / denom) * 100));
    return {
      id: opt.id,
      text: opt.text,
      votes: count,
      percentage,
      voters,
    };
  });

  return {
    id: pollRow.id,
    question: pollRow.question,
    options,
    isAnonymous: pollRow.isAnonymous,
    allowMultiple: pollRow.allowMultiple,
    correctOptionId: pollRow.correctOptionId ?? null,
    isClosed: pollRow.isClosed,
    totalVotes,
    totalVoters,
    myVotes,
  };
}

async function hydrateMessages(
  msgRows: Array<typeof messages.$inferSelect>,
  convType: string,
  currentUserId: string,
  viewerIsPremium: boolean,
  trackViews: boolean
): Promise<MessageDTO[]> {
  if (msgRows.length === 0) return [];

  const msgIds = msgRows.map((m) => m.id);
  const viewIncrements = new Set<string>();

  if (convType === "channel" && trackViews) {
    const existingViews = await db
      .select({ messageId: messageViews.messageId })
      .from(messageViews)
      .where(
        and(
          eq(messageViews.userId, currentUserId),
          inArray(messageViews.messageId, msgIds)
        )
      );
    const seenSet = new Set(existingViews.map((v) => v.messageId));
    const unseenIds = msgIds.filter((id) => !seenSet.has(id));
    if (unseenIds.length > 0) {
      const inserted = await db
        .insert(messageViews)
        .values(
          unseenIds.map((messageId) => ({
            id: crypto.randomUUID(),
            messageId,
            userId: currentUserId,
          }))
        )
        .onConflictDoNothing()
        .returning({ messageId: messageViews.messageId });
      for (const r of inserted) viewIncrements.add(r.messageId);
      if (inserted.length > 0) {
        await db
          .update(messages)
          .set({ viewsCount: sql`${messages.viewsCount} + 1` })
          .where(
            inArray(
              messages.id,
              inserted.map((r) => r.messageId)
            )
          );
      }
    }
  }

  const hasPoll = msgRows.some((m) => m.kind === "poll");
  const hasGiveaway = msgRows.some((m) => m.kind === "giveaway");
  const msgById = new Map<string, typeof messages.$inferSelect>();
  for (const m of msgRows) msgById.set(m.id, m);

  const missingReplyIds = Array.from(
    new Set(
      msgRows
        .map((m) => m.replyToId)
        .filter((id): id is string => Boolean(id) && !msgById.has(id!))
    )
  );

  const [pollRows, giveawayRows, commentCountRows, extraReplyRows] = await Promise.all([
    hasPoll
      ? db.select().from(polls).where(inArray(polls.messageId, msgIds))
      : Promise.resolve([]),
    hasGiveaway
      ? db.select().from(giveaways).where(inArray(giveaways.messageId, msgIds))
      : Promise.resolve([]),
    convType === "channel"
      ? db
          .select({
            messageId: messageComments.messageId,
            cnt: sql<number>`count(*)::int`,
          })
          .from(messageComments)
          .where(inArray(messageComments.messageId, msgIds))
          .groupBy(messageComments.messageId)
      : Promise.resolve([]),
    missingReplyIds.length > 0
      ? db.select().from(messages).where(inArray(messages.id, missingReplyIds))
      : Promise.resolve([]),
  ]);

  for (const r of extraReplyRows) msgById.set(r.id, r);

  const pollByMsgId = new Map<string, typeof polls.$inferSelect>();
  for (const p of pollRows) pollByMsgId.set(p.messageId, p);

  const giveawayByMsgId = new Map<string, typeof giveaways.$inferSelect>();
  for (const g of giveawayRows) giveawayByMsgId.set(g.messageId, g);

  const votesByPollId = new Map<string, Array<typeof pollVotes.$inferSelect>>();
  const partsByGiveawayId = new Map<
    string,
    Array<typeof giveawayParticipants.$inferSelect>
  >();
  const extraUserIds = new Set<string>();

  const [voteRows, partRows] = await Promise.all([
    pollRows.length > 0
      ? db
          .select()
          .from(pollVotes)
          .where(
            inArray(
              pollVotes.pollId,
              pollRows.map((p) => p.id)
            )
          )
      : Promise.resolve([]),
    giveawayRows.length > 0
      ? db
          .select()
          .from(giveawayParticipants)
          .where(
            inArray(
              giveawayParticipants.giveawayId,
              giveawayRows.map((g) => g.id)
            )
          )
      : Promise.resolve([]),
  ]);

  for (const v of voteRows) {
    const arr = votesByPollId.get(v.pollId) ?? [];
    arr.push(v);
    votesByPollId.set(v.pollId, arr);
    extraUserIds.add(v.userId);
  }
  for (const g of giveawayRows) {
    for (const wid of g.winnerIds ?? []) extraUserIds.add(wid);
  }
  for (const p of partRows) {
    const arr = partsByGiveawayId.get(p.giveawayId) ?? [];
    arr.push(p);
    partsByGiveawayId.set(p.giveawayId, arr);
  }

  const commentCounts = new Map<string, number>();
  for (const r of commentCountRows) {
    commentCounts.set(r.messageId, Number(r.cnt ?? 0));
  }

  for (const m of msgRows) extraUserIds.add(m.senderId);
  for (const r of extraReplyRows) extraUserIds.add(r.senderId);

  const userRows =
    extraUserIds.size > 0
      ? await db
          .select()
          .from(users)
          .where(inArray(users.id, Array.from(extraUserIds)))
      : [];

  const userMap = new Map<string, PublicUser>();
  for (const u of userRows) userMap.set(u.id, serializeUser(u));

  return msgRows.map((m) => {
    const sender = userMap.get(m.senderId) ?? null;
    const replyTarget = m.replyToId ? msgById.get(m.replyToId) : null;
    const replySender = replyTarget ? userMap.get(replyTarget.senderId) : null;
    const pollRow = pollByMsgId.get(m.id);
    const giveawayRow = giveawayByMsgId.get(m.id);

    const replyPreview = replyTarget
      ? {
          id: replyTarget.id,
          kind: replyTarget.kind as MessageKind,
          content:
            replyTarget.content ||
            (replyTarget.kind === "image"
              ? "Фотография"
              : replyTarget.kind === "voice"
                ? "Голосовое сообщение"
                : replyTarget.kind === "gif"
                  ? "GIF-анимация"
                  : replyTarget.kind === "sticker"
                    ? "Стикер"
                    : replyTarget.kind === "poll"
                      ? "Опрос"
                      : replyTarget.kind === "giveaway"
                        ? "Розыгрыш"
                        : replyTarget.attachmentName || "Вложение"),
          senderName: replySender?.displayName ?? "Участник",
        }
      : null;

    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      sender: sender
        ? {
            id: sender.id,
            username: sender.username,
            displayName: sender.displayName,
            avatarUrl: sender.avatarUrl,
            avatarColor: sender.avatarColor,
            nameFont: sender.nameFont,
            nameColor: sender.nameColor,
            isPremium: sender.isPremium,
            isBot: sender.isBot,
            statusEmoji: sender.statusEmoji,
          }
        : null,
      kind: m.kind as MessageKind,
      content: m.content,
      attachmentUrl: m.attachmentUrl ?? null,
      attachmentName: m.attachmentName ?? null,
      attachmentMime: m.attachmentMime ?? null,
      attachmentSize: m.attachmentSize ?? null,
      voiceDurationSec: m.voiceDurationSec ?? null,
      voiceWaveform: m.voiceWaveform ?? null,
      voiceTranscript: viewerIsPremium ? m.voiceTranscript ?? null : null,
      replyToId: m.replyToId ?? null,
      replyTo: replyPreview,
      forwardedFromName: m.forwardedFromName ?? null,
      reactions: m.reactions ?? {},
      viewsCount: m.viewsCount + (viewIncrements.has(m.id) ? 1 : 0),
      commentsCount: commentCounts.get(m.id) ?? 0,
      isEdited: m.isEdited,
      poll: pollRow
        ? buildPollDTO(
            pollRow,
            votesByPollId.get(pollRow.id) ?? [],
            userMap,
            currentUserId
          )
        : null,
      giveaway: giveawayRow
        ? buildGiveawayDTO(
            giveawayRow,
            partsByGiveawayId.get(giveawayRow.id) ?? [],
            userMap,
            currentUserId
          )
        : null,
      createdAt: new Date(m.createdAt).toISOString(),
    };
  });
}

export async function getConversationMessages(
  conversationId: string,
  currentUserId: string,
  markRead = true,
  opts: {
    limit?: number;
    before?: Date | null;
    viewerIsPremium?: boolean;
    convType?: string;
    trackViews?: boolean;
  } = {}
): Promise<MessageDTO[]> {
  let convType = opts.convType;
  if (!convType) {
    const [conv] = await db
      .select({ type: conversations.type })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) return [];
    convType = conv.type;
  }

  if (convType === "channel") {
    void finalizeDueGiveaways(false).catch(() => {});
    void publishDueScheduledPosts(false).catch(() => {});
  }

  let viewerIsPremium = opts.viewerIsPremium;
  if (viewerIsPremium === undefined) {
    const [viewerRow] = await db
      .select({
        username: users.username,
        isPremium: users.isPremium,
        premiumUntil: users.premiumUntil,
      })
      .from(users)
      .where(eq(users.id, currentUserId))
      .limit(1);
    viewerIsPremium = viewerRow ? isUserPremiumActive(viewerRow) : false;
  }

  const limit = Math.max(20, Math.min(250, opts.limit ?? 100));
  const conditions = [eq(messages.conversationId, conversationId)];
  if (convType === "channel") {
    conditions.push(ne(messages.kind, "system"));
  }
  if (opts.before) {
    conditions.push(lt(messages.createdAt, opts.before));
  }

  const descRows = await db
    .select()
    .from(messages)
    .where(and(...conditions))
    .orderBy(desc(messages.createdAt))
    .limit(limit);

  if (markRead && !opts.before) {
    void db
      .update(conversationMembers)
      .set({ lastReadAt: new Date() })
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, currentUserId)
        )
      )
      .catch(() => {});
  }

  const msgRows = descRows.reverse();
  const trackViews = opts.trackViews ?? markRead;
  return hydrateMessages(msgRows, convType, currentUserId, viewerIsPremium, trackViews);
}

export async function getSingleMessageDTO(
  messageId: string,
  convType: string,
  currentUserId: string,
  viewerIsPremium: boolean
): Promise<MessageDTO | null> {
  const [row] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!row) return null;
  const list = await hydrateMessages([row], convType, currentUserId, viewerIsPremium, false);
  return list[0] ?? null;
}

export async function getUserCalls(
  userId: string
): Promise<{ calls: CallDTO[]; incomingCall: CallDTO | null }> {
  const staleCutoff = new Date(Date.now() - 90_000);
  void db
    .update(calls)
    .set({ status: "missed", endedAt: new Date() })
    .where(and(eq(calls.status, "ringing"), sql`${calls.createdAt} < ${staleCutoff}`))
    .catch(() => {});

  const myConvRows = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .where(eq(conversationMembers.userId, userId));

  const myConvIds = myConvRows.map((r) => r.conversationId);
  if (myConvIds.length === 0) {
    return { calls: [], incomingCall: null };
  }

  const [callRows, blockedRows] = await Promise.all([
    db
      .select({
        call: calls,
        convTitle: conversations.title,
        convType: conversations.type,
      })
      .from(calls)
      .innerJoin(conversations, eq(conversations.id, calls.conversationId))
      .where(inArray(calls.conversationId, myConvIds))
      .orderBy(desc(calls.createdAt))
      .limit(50),
    db
      .select({ blockedId: userBlocks.blockedId })
      .from(userBlocks)
      .where(eq(userBlocks.blockerId, userId)),
  ]);

  if (callRows.length === 0) return { calls: [], incomingCall: null };

  const blockedSet = new Set(blockedRows.map((b) => b.blockedId));
  const userIds = new Set<string>([userId]);
  for (const r of callRows) {
    userIds.add(r.call.callerId);
    if (r.call.calleeId) userIds.add(r.call.calleeId);
  }

  const userRows = await db
    .select()
    .from(users)
    .where(inArray(users.id, Array.from(userIds)));

  const userMap = new Map<string, PublicUser>();
  for (const u of userRows) userMap.set(u.id, serializeUser(u));

  const currentUser = userMap.get(userId);
  const dtos: CallDTO[] = [];
  let incomingCall: CallDTO | null = null;

  for (const { call, convTitle, convType } of callRows) {
    const caller = userMap.get(call.callerId);
    if (!caller) continue;
    const callee = call.calleeId ? userMap.get(call.calleeId) ?? null : null;

    const peerName =
      convType === "direct"
        ? call.callerId === userId
          ? callee?.displayName || convTitle || "Звонок"
          : caller.displayName
        : convTitle || "Групповой звонок";

    const dto: CallDTO = {
      id: call.id,
      conversationId: call.conversationId,
      conversationTitle: peerName,
      callerId: call.callerId,
      calleeId: call.calleeId ?? null,
      callType: call.callType as CallType,
      status: call.status as CallStatus,
      durationSec: call.durationSec,
      createdAt: new Date(call.createdAt).toISOString(),
      endedAt: call.endedAt ? new Date(call.endedAt).toISOString() : null,
      caller,
      callee,
    };
    dtos.push(dto);

    if (
      !incomingCall &&
      call.status === "ringing" &&
      call.callerId !== userId &&
      !blockedSet.has(call.callerId) &&
      currentUser?.allowCalls !== false &&
      Date.now() - new Date(call.createdAt).getTime() < 90_000
    ) {
      if (!call.calleeId || call.calleeId === userId) {
        incomingCall = dto;
      }
    }
  }

  return { calls: dtos, incomingCall };
}

export async function getSingleCallDTO(
  callId: string,
  viewerId: string
): Promise<CallDTO | null> {
  const rows = await db
    .select({
      call: calls,
      convTitle: conversations.title,
      convType: conversations.type,
    })
    .from(calls)
    .innerJoin(conversations, eq(conversations.id, calls.conversationId))
    .where(eq(calls.id, callId))
    .limit(1);

  if (rows.length === 0) return null;
  const { call, convTitle, convType } = rows[0];
  const ids = [call.callerId, ...(call.calleeId ? [call.calleeId] : [])];
  const uRows = await db.select().from(users).where(inArray(users.id, ids));
  const map = new Map(uRows.map((u) => [u.id, serializeUser(u)]));
  const caller = map.get(call.callerId);
  if (!caller) return null;
  const callee = call.calleeId ? map.get(call.calleeId) ?? null : null;

  const title =
    convType === "direct"
      ? call.callerId === viewerId
        ? callee?.displayName || convTitle || "Звонок"
        : caller.displayName
      : convTitle || "Групповой звонок";

  return {
    id: call.id,
    conversationId: call.conversationId,
    conversationTitle: title,
    callerId: call.callerId,
    calleeId: call.calleeId ?? null,
    callType: call.callType as CallType,
    status: call.status as CallStatus,
    durationSec: call.durationSec,
    createdAt: new Date(call.createdAt).toISOString(),
    endedAt: call.endedAt ? new Date(call.endedAt).toISOString() : null,
    caller,
    callee,
  };
}

export async function getUnreadCountForUser(userId: string): Promise<number> {
  const res = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM messages m
     JOIN conversation_members cm
       ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
     JOIN conversations c ON c.id = m.conversation_id
     WHERE c.type <> 'saved'
       AND cm.is_muted = false
       AND m.sender_id <> $1
       AND m.created_at > cm.last_read_at
       AND NOT (c.type = 'channel' AND m.kind = 'system')`,
    [userId]
  );
  return Number(res.rows[0]?.total ?? 0);
}
