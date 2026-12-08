import crypto from "crypto";
import { and, desc, eq, gt, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  calls,
  conversationMembers,
  conversations,
  messageComments,
  messages,
  polls,
  pollVotes,
  sessions,
  uploads,
  users,
} from "@/db/schema";
import {
  decryptSecret,
  generateInviteSlug,
  normalizeUsername,
  pickAvatarColor,
} from "@/lib/auth";
import type { InvitePreviewDTO } from "@/lib/types";

const DEFAULT_LEGACY_ORIGIN = "https://mc-madcompany-production.up.railway.app";

export function getLegacyOrigin(): string | null {
  const raw = process.env.LEGACY_MC_ORIGIN?.trim();
  if (raw === "off" || raw === "false" || raw === "0") return null;
  const candidate = (raw || DEFAULT_LEGACY_ORIGIN).replace(/\/+$/, "");
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(candidate)) return null;
  return candidate;
}

function cleanUploadUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith("/api/uploads/")) {
    return trimmed.split("?")[0];
  }
  return trimmed;
}

function safeDate(value: unknown, fallback = new Date()): Date {
  if (!value) return fallback;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? fallback : d;
}

async function legacyFetch(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    timeoutMs?: number;
  } = {}
): Promise<Response | null> {
  const origin = getLegacyOrigin();
  if (!origin) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);
  try {
    const headers: Record<string, string> = {};
    if (options.token) {
      headers["x-mc-session"] = options.token;
    }
    let bodyStr: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      bodyStr = JSON.stringify(options.body);
    }
    return await fetch(`${origin}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: bodyStr,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface LegacyUserPayload {
  id?: string;
  userId?: string;
  username?: string;
  displayName?: string;
  roleTitle?: string;
  bio?: string;
  statusEmoji?: string | null;
  avatarUrl?: string | null;
  avatarColor?: string;
  status?: string;
  allowCalls?: boolean;
  isFounder?: boolean;
  lastSeenAt?: string;
  createdAt?: string;
}

export interface LegacyLoginResult {
  ok: true;
  user: LegacyUserPayload;
  sessionToken: string;
  inviteCodeMeta?: {
    fingerprint?: string;
    createdAt?: string;
    usedAt?: string | null;
  } | null;
}

export async function tryLegacyLogin(
  username: string,
  code: string,
  timeoutMs = 12_000
): Promise<LegacyLoginResult | { ok: false; error?: string; unreachable?: boolean }> {
  const origin = getLegacyOrigin();
  if (!origin) return { ok: false, unreachable: true };

  const res = await legacyFetch("/api/auth/login", {
    method: "POST",
    body: { username, code },
    timeoutMs,
  });

  if (!res) return { ok: false, unreachable: true };
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.user || !data?.sessionToken) {
    return { ok: false, error: typeof data?.error === "string" ? data.error : undefined };
  }

  // Also attempt to fetch /api/auth/me for inviteCodeMeta
  let inviteCodeMeta = data.inviteCodeMeta ?? null;
  if (!inviteCodeMeta) {
    const meRes = await legacyFetch("/api/auth/me", {
      token: data.sessionToken,
      timeoutMs: 8_000,
    });
    if (meRes?.ok) {
      const meData = await meRes.json().catch(() => null);
      if (meData?.inviteCodeMeta) inviteCodeMeta = meData.inviteCodeMeta;
      if (meData?.user) {
        return {
          ok: true,
          user: { ...data.user, ...meData.user },
          sessionToken: String(data.sessionToken),
          inviteCodeMeta,
        };
      }
    }
  }

  return {
    ok: true,
    user: data.user,
    sessionToken: String(data.sessionToken),
    inviteCodeMeta,
  };
}

export async function upsertLegacyUser(
  raw: LegacyUserPayload,
  opts: { isPrimaryLogin?: boolean; cache?: Map<string, string> } = {}
): Promise<typeof users.$inferSelect | null> {
  const legacyId = String(raw.id || raw.userId || "").trim();
  if (!legacyId) return null;

  const normalizedUsername = raw.username
    ? normalizeUsername(String(raw.username)).replace(/[^a-z0-9_]/g, "")
    : "";
  const fallbackUsername =
    normalizedUsername.length >= 3
      ? normalizedUsername
      : `user_${legacyId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10).toLowerCase()}`;

  const displayName = String(raw.displayName || fallbackUsername).trim().slice(0, 60) || fallbackUsername;
  const avatarUrl = cleanUploadUrl(raw.avatarUrl);
  const avatarColor =
    typeof raw.avatarColor === "string" && /^#[0-9a-fA-F]{6}$/.test(raw.avatarColor)
      ? raw.avatarColor
      : pickAvatarColor(fallbackUsername);
  const status =
    raw.status === "online" ||
    raw.status === "away" ||
    raw.status === "busy" ||
    raw.status === "offline"
      ? raw.status
      : "offline";

  // 1. Check by legacyId
  const [byLegacy] = await db
    .select()
    .from(users)
    .where(eq(users.legacyId, legacyId))
    .limit(1);

  if (byLegacy) {
    if (opts.isPrimaryLogin) {
      const [updated] = await db
        .update(users)
        .set({
          displayName,
          roleTitle: raw.roleTitle !== undefined ? String(raw.roleTitle ?? "").slice(0, 80) : byLegacy.roleTitle,
          bio: raw.bio !== undefined ? String(raw.bio ?? "").slice(0, 240) : byLegacy.bio,
          statusEmoji: raw.statusEmoji !== undefined ? (raw.statusEmoji ? String(raw.statusEmoji).slice(0, 8) : null) : byLegacy.statusEmoji,
          avatarUrl: avatarUrl ?? byLegacy.avatarUrl,
          avatarColor,
          allowCalls: typeof raw.allowCalls === "boolean" ? raw.allowCalls : byLegacy.allowCalls,
          isFounder: typeof raw.isFounder === "boolean" ? raw.isFounder || byLegacy.isFounder : byLegacy.isFounder,
          isShadow: false,
          status: "online",
          lastSeenAt: new Date(),
        })
        .where(eq(users.id, byLegacy.id))
        .returning();
      opts.cache?.set(legacyId, updated.id);
      return updated;
    } else if (byLegacy.isShadow) {
      // Refresh shadow profile fields if newer metadata available
      const [updated] = await db
        .update(users)
        .set({
          displayName: raw.displayName ? displayName : byLegacy.displayName,
          roleTitle: raw.roleTitle !== undefined ? String(raw.roleTitle ?? "").slice(0, 80) : byLegacy.roleTitle,
          bio: raw.bio !== undefined ? String(raw.bio ?? "").slice(0, 240) : byLegacy.bio,
          statusEmoji: raw.statusEmoji !== undefined ? (raw.statusEmoji ? String(raw.statusEmoji).slice(0, 8) : null) : byLegacy.statusEmoji,
          avatarUrl: avatarUrl ?? byLegacy.avatarUrl,
          avatarColor,
        })
        .where(eq(users.id, byLegacy.id))
        .returning();
      opts.cache?.set(legacyId, updated.id);
      return updated;
    }
    opts.cache?.set(legacyId, byLegacy.id);
    return byLegacy;
  }

  // 2. Check by username
  const [byUsername] = await db
    .select()
    .from(users)
    .where(eq(users.username, fallbackUsername))
    .limit(1);

  if (byUsername) {
    if (byUsername.isShadow || opts.isPrimaryLogin) {
      const [updated] = await db
        .update(users)
        .set({
          legacyId,
          displayName,
          roleTitle: raw.roleTitle !== undefined ? String(raw.roleTitle ?? "").slice(0, 80) : byUsername.roleTitle,
          bio: raw.bio !== undefined ? String(raw.bio ?? "").slice(0, 240) : byUsername.bio,
          statusEmoji: raw.statusEmoji !== undefined ? (raw.statusEmoji ? String(raw.statusEmoji).slice(0, 8) : null) : byUsername.statusEmoji,
          avatarUrl: avatarUrl ?? byUsername.avatarUrl,
          avatarColor,
          allowCalls: typeof raw.allowCalls === "boolean" ? raw.allowCalls : byUsername.allowCalls,
          isFounder: typeof raw.isFounder === "boolean" ? raw.isFounder || byUsername.isFounder : byUsername.isFounder,
          isShadow: opts.isPrimaryLogin ? false : byUsername.isShadow,
          status: opts.isPrimaryLogin ? "online" : byUsername.status,
          lastSeenAt: opts.isPrimaryLogin ? new Date() : byUsername.lastSeenAt,
        })
        .where(eq(users.id, byUsername.id))
        .returning();
      opts.cache?.set(legacyId, updated.id);
      return updated;
    }
    // Username belongs to a distinct local non-shadow account; assign suffix to shadow peer
    const suffixed = `${fallbackUsername.slice(0, 22)}_${legacyId.slice(0, 4).toLowerCase()}`;
    const newId = crypto.randomUUID();
    const [inserted] = await db
      .insert(users)
      .values({
        id: newId,
        legacyId,
        username: suffixed,
        displayName,
        roleTitle: String(raw.roleTitle ?? "").slice(0, 80),
        bio: String(raw.bio ?? "").slice(0, 240),
        statusEmoji: raw.statusEmoji ? String(raw.statusEmoji).slice(0, 8) : null,
        avatarUrl,
        avatarColor,
        status,
        allowCalls: typeof raw.allowCalls === "boolean" ? raw.allowCalls : true,
        isFounder: Boolean(raw.isFounder),
        isShadow: !opts.isPrimaryLogin,
        lastSeenAt: safeDate(raw.lastSeenAt),
        createdAt: safeDate(raw.createdAt),
      })
      .onConflictDoNothing()
      .returning();
    if (inserted) {
      opts.cache?.set(legacyId, inserted.id);
      return inserted;
    }
  }

  // 3. Insert fresh user (using legacyId as local id if it's a clean UUID/id, else randomUUID)
  const localId = crypto.randomUUID();
  const [created] = await db
    .insert(users)
    .values({
      id: localId,
      legacyId,
      username: fallbackUsername,
      displayName,
      roleTitle: String(raw.roleTitle ?? "").slice(0, 80),
      bio: String(raw.bio ?? "").slice(0, 240),
      statusEmoji: raw.statusEmoji ? String(raw.statusEmoji).slice(0, 8) : null,
      avatarUrl,
      avatarColor,
      status: opts.isPrimaryLogin ? "online" : status,
      allowCalls: typeof raw.allowCalls === "boolean" ? raw.allowCalls : true,
      isFounder: Boolean(raw.isFounder),
      isShadow: !opts.isPrimaryLogin,
      lastSeenAt: opts.isPrimaryLogin ? new Date() : safeDate(raw.lastSeenAt, new Date(Date.now() - 3600_000)),
      createdAt: safeDate(raw.createdAt),
    })
    .onConflictDoNothing()
    .returning();

  if (created) {
    opts.cache?.set(legacyId, created.id);
    return created;
  }

  // Race retry
  const [retry] = await db
    .select()
    .from(users)
    .where(eq(users.legacyId, legacyId))
    .limit(1);
  if (retry) {
    opts.cache?.set(legacyId, retry.id);
    return retry;
  }
  return null;
}

async function resolveLegacyUserId(
  legacyId: string | null | undefined,
  fallbackPayload: LegacyUserPayload | null | undefined,
  cache: Map<string, string>
): Promise<string | null> {
  if (!legacyId) return null;
  const cached = cache.get(legacyId);
  if (cached) return cached;

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.legacyId, legacyId))
    .limit(1);
  if (existing) {
    cache.set(legacyId, existing.id);
    return existing.id;
  }

  const created = await upsertLegacyUser(
    { ...(fallbackPayload ?? {}), id: legacyId },
    { isPrimaryLogin: false, cache }
  );
  return created?.id ?? null;
}

export async function fetchAndCacheLegacyUpload(
  uploadId: string,
  legacyToken: string,
  ownerId: string | null = null
): Promise<typeof uploads.$inferSelect | null> {
  if (!/^[a-zA-Z0-9._-]{1,180}$/.test(uploadId)) return null;

  const [existing] = await db
    .select()
    .from(uploads)
    .where(eq(uploads.id, uploadId))
    .limit(1);
  if (existing) return existing;

  const res = await legacyFetch(`/api/uploads/${encodeURIComponent(uploadId)}`, {
    token: legacyToken,
    timeoutMs: 15_000,
  });
  if (!res || !res.ok) return null;

  const contentType =
    res.headers.get("content-type")?.split(";")[0]?.trim() || "application/octet-stream";
  const arrBuf = await res.arrayBuffer();
  if (arrBuf.byteLength === 0 || arrBuf.byteLength > 20 * 1024 * 1024) return null;
  const buf = Buffer.from(arrBuf);

  const [saved] = await db
    .insert(uploads)
    .values({
      id: uploadId,
      ownerId,
      filename: uploadId,
      mimeType: contentType,
      sizeBytes: buf.length,
      data: buf,
    })
    .onConflictDoNothing()
    .returning();

  if (saved) return saved;
  const [retry] = await db
    .select()
    .from(uploads)
    .where(eq(uploads.id, uploadId))
    .limit(1);
  return retry ?? null;
}

export async function getAnyActiveLegacyToken(): Promise<string | null> {
  const rows = await db
    .select({ enc: sessions.legacyTokenEnc })
    .from(sessions)
    .where(and(isNotNull(sessions.legacyTokenEnc), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.createdAt))
    .limit(3);

  for (const r of rows) {
    const dec = decryptSecret(r.enc);
    if (dec) return dec;
  }
  return null;
}

async function cacheAvatarIfLocalUpload(
  url: string | null | undefined,
  legacyToken: string,
  ownerId: string | null
): Promise<void> {
  if (!url || !url.startsWith("/api/uploads/")) return;
  const id = url.slice("/api/uploads/".length).split("?")[0];
  if (!id || !/^[a-zA-Z0-9._-]{1,180}$/.test(id)) return;
  await fetchAndCacheLegacyUpload(id, legacyToken, ownerId).catch(() => {});
}

async function importConversationMessages(
  localConvId: string,
  legacyConvId: string,
  convType: string,
  legacyPinnedMsgId: string | null,
  localUserId: string,
  legacyToken: string,
  userCache: Map<string, string>
): Promise<number> {
  const res = await legacyFetch(
    `/api/conversations/${encodeURIComponent(legacyConvId)}/messages`,
    { token: legacyToken, timeoutMs: 12_000 }
  );
  if (!res || !res.ok) return 0;
  const data = await res.json().catch(() => null);
  const rawMessages = Array.isArray(data?.messages) ? data.messages : [];
  if (rawMessages.length === 0) return 0;

  const msgIdMap = new Map<string, string>(); // legacyMsgId -> localMsgId
  const pendingReplies: Array<{ localMsgId: string; legacyReplyToId: string }> = [];
  let importedCount = 0;

  for (const m of rawMessages as any[]) {
    const legacyMsgId = String(m?.id ?? "").trim();
    if (!legacyMsgId) continue;

    // Resolve sender
    const senderLegacyId = String(m?.senderId ?? m?.sender?.id ?? "").trim();
    const senderLocalId =
      (await resolveLegacyUserId(senderLegacyId, m?.sender, userCache)) ?? localUserId;

    // Remap reactions Record<emoji, userId[]>
    const remappedReactions: Record<string, string[]> = {};
    if (m?.reactions && typeof m.reactions === "object") {
      for (const [emoji, list] of Object.entries(m.reactions)) {
        if (!Array.isArray(list) || list.length === 0) continue;
        const mappedUsers: string[] = [];
        for (const uid of list) {
          const s = String(uid ?? "").trim();
          if (!s) continue;
          const localUid = await resolveLegacyUserId(s, null, userCache);
          if (localUid && !mappedUsers.includes(localUid)) mappedUsers.push(localUid);
        }
        if (mappedUsers.length > 0) remappedReactions[emoji] = mappedUsers;
      }
    }

    const [existing] = await db
      .select({ id: messages.id, reactions: messages.reactions, viewsCount: messages.viewsCount })
      .from(messages)
      .where(eq(messages.legacyId, legacyMsgId))
      .limit(1);

    let localMsgId: string;
    if (existing) {
      localMsgId = existing.id;
      msgIdMap.set(legacyMsgId, localMsgId);
      // Merge reactions and higher viewsCount
      const mergedReactions: Record<string, string[]> = { ...(existing.reactions ?? {}) };
      for (const [emoji, uids] of Object.entries(remappedReactions)) {
        const set = new Set([...(mergedReactions[emoji] ?? []), ...uids]);
        mergedReactions[emoji] = Array.from(set);
      }
      const nextViews = Math.max(existing.viewsCount ?? 0, Number(m.viewsCount ?? 0));
      await db
        .update(messages)
        .set({ reactions: mergedReactions, viewsCount: nextViews })
        .where(eq(messages.id, localMsgId))
        .catch(() => {});
    } else {
      localMsgId = crypto.randomUUID();
      const kind =
        typeof m.kind === "string" &&
        ["text", "image", "file", "voice", "gif", "sticker", "poll", "call", "system"].includes(m.kind)
          ? m.kind
          : "text";
      const createdAt = safeDate(m.createdAt);
      const attachmentUrl = cleanUploadUrl(m.attachmentUrl);

      const [inserted] = await db
        .insert(messages)
        .values({
          id: localMsgId,
          legacyId: legacyMsgId,
          conversationId: localConvId,
          senderId: senderLocalId,
          kind,
          content: String(m.content ?? ""),
          attachmentUrl,
          attachmentName: m.attachmentName ? String(m.attachmentName).slice(0, 200) : null,
          attachmentMime: m.attachmentMime ? String(m.attachmentMime).slice(0, 120) : null,
          attachmentSize: typeof m.attachmentSize === "number" ? m.attachmentSize : null,
          voiceDurationSec: typeof m.voiceDurationSec === "number" ? m.voiceDurationSec : null,
          voiceWaveform: Array.isArray(m.voiceWaveform)
            ? m.voiceWaveform.map((n: unknown) => Number(n) || 0).slice(0, 64)
            : null,
          forwardedFromName: m.forwardedFromName ? String(m.forwardedFromName).slice(0, 100) : null,
          reactions: remappedReactions,
          viewsCount: Math.max(0, Number(m.viewsCount ?? 0)),
          isEdited: Boolean(m.isEdited),
          createdAt,
          updatedAt: createdAt,
        })
        .onConflictDoNothing()
        .returning({ id: messages.id });

      if (inserted) {
        localMsgId = inserted.id;
        importedCount++;
      } else {
        const [retry] = await db
          .select({ id: messages.id })
          .from(messages)
          .where(eq(messages.legacyId, legacyMsgId))
          .limit(1);
        if (!retry) continue;
        localMsgId = retry.id;
      }
      msgIdMap.set(legacyMsgId, localMsgId);

      const replyLegacyId = m.replyToId || m.replyTo?.id;
      if (replyLegacyId) {
        pendingReplies.push({
          localMsgId,
          legacyReplyToId: String(replyLegacyId),
        });
      }
    }

    // Sync poll if present
    if (m.poll && typeof m.poll === "object" && Array.isArray(m.poll.options)) {
      const [existingPoll] = await db
        .select()
        .from(polls)
        .where(eq(polls.messageId, localMsgId))
        .limit(1);

      const opts = m.poll.options.map((o: any, idx: number) => ({
        id: String(o?.id ?? `opt_${idx}`),
        text: String(o?.text ?? ""),
      }));
      const legacyCounts: Record<string, number> = {};
      for (const o of m.poll.options as any[]) {
        if (o?.id && typeof o.votes === "number") {
          legacyCounts[String(o.id)] = o.votes;
        }
      }

      let pollId: string;
      if (existingPoll) {
        pollId = existingPoll.id;
      } else {
        pollId = crypto.randomUUID();
        await db
          .insert(polls)
          .values({
            id: pollId,
            messageId: localMsgId,
            question: String(m.poll.question ?? m.content ?? "Опрос"),
            options: opts,
            isAnonymous: Boolean(m.poll.isAnonymous),
            allowMultiple: Boolean(m.poll.allowMultiple),
            correctOptionId: m.poll.correctOptionId ? String(m.poll.correctOptionId) : null,
            isClosed: Boolean(m.poll.isClosed),
            legacyVoteCounts: Object.keys(legacyCounts).length > 0 ? legacyCounts : null,
            legacyTotalVoters:
              typeof m.poll.totalVoters === "number" ? m.poll.totalVoters : null,
          })
          .onConflictDoNothing();
      }

      // Import current user's votes
      if (Array.isArray(m.poll.myVotes)) {
        for (const optId of m.poll.myVotes) {
          if (!optId) continue;
          await db
            .insert(pollVotes)
            .values({
              id: crypto.randomUUID(),
              pollId,
              optionId: String(optId),
              userId: localUserId,
            })
            .onConflictDoNothing();
        }
      }

      // Import visible non-anonymous voters
      for (const o of m.poll.options as any[]) {
        if (!Array.isArray(o?.voters) || !o?.id) continue;
        for (const voter of o.voters) {
          const vLocalId = await resolveLegacyUserId(voter?.id, voter, userCache);
          if (!vLocalId) continue;
          await db
            .insert(pollVotes)
            .values({
              id: crypto.randomUUID(),
              pollId,
              optionId: String(o.id),
              userId: vLocalId,
            })
            .onConflictDoNothing();
        }
      }
    }

    // Import channel comments when post has comments
    if (convType === "channel" && Number(m.commentsCount ?? 0) > 0) {
      const cRes = await legacyFetch(
        `/api/messages/${encodeURIComponent(legacyMsgId)}/comments`,
        { token: legacyToken, timeoutMs: 8_000 }
      );
      if (cRes?.ok) {
        const cData = await cRes.json().catch(() => null);
        const commentsList = Array.isArray(cData?.comments) ? cData.comments : [];
        for (const c of commentsList as any[]) {
          const legCId = String(c?.id ?? "").trim();
          if (!legCId) continue;
          const cSenderLocal =
            (await resolveLegacyUserId(c?.senderId ?? c?.sender?.id, c?.sender, userCache)) ??
            localUserId;
          await db
            .insert(messageComments)
            .values({
              id: crypto.randomUUID(),
              legacyId: legCId,
              messageId: localMsgId,
              senderId: cSenderLocal,
              content: String(c?.content ?? ""),
              createdAt: safeDate(c?.createdAt),
            })
            .onConflictDoNothing();
        }
      }
    }
  }

  // Link replyToId
  for (const item of pendingReplies) {
    let targetLocalId = msgIdMap.get(item.legacyReplyToId);
    if (!targetLocalId) {
      const [found] = await db
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.legacyId, item.legacyReplyToId))
        .limit(1);
      targetLocalId = found?.id;
    }
    if (targetLocalId) {
      await db
        .update(messages)
        .set({ replyToId: targetLocalId })
        .where(eq(messages.id, item.localMsgId))
        .catch(() => {});
    }
  }

  // Link pinnedMessageId
  if (legacyPinnedMsgId) {
    const pinnedLocalId = msgIdMap.get(legacyPinnedMsgId);
    if (pinnedLocalId) {
      await db
        .update(conversations)
        .set({ pinnedMessageId: pinnedLocalId })
        .where(eq(conversations.id, localConvId))
        .catch(() => {});
    }
  }

  return importedCount;
}

export interface LegacySyncStats {
  usersSynced: number;
  conversationsSynced: number;
  channelsDiscovered: number;
  messagesImported: number;
}

export async function syncLegacyAccountData(
  localUserId: string,
  legacyUserId: string,
  legacyToken: string,
  sessionId?: string
): Promise<LegacySyncStats> {
  const stats: LegacySyncStats = {
    usersSynced: 0,
    conversationsSynced: 0,
    channelsDiscovered: 0,
    messagesImported: 0,
  };

  if (!getLegacyOrigin()) return stats;

  const userCache = new Map<string, string>();
  userCache.set(legacyUserId, localUserId);
  const convIdMap = new Map<string, string>(); // legacyConvId -> localConvId

  // Fetch directory users, user's conversations, discoverable channels, and calls in parallel
  const [usersRes, convsRes, discoverRes, callsRes] = await Promise.all([
    legacyFetch("/api/users", { token: legacyToken, timeoutMs: 10_000 }),
    legacyFetch("/api/conversations", { token: legacyToken, timeoutMs: 10_000 }),
    legacyFetch("/api/conversations?discover=channels", { token: legacyToken, timeoutMs: 10_000 }),
    legacyFetch("/api/calls", { token: legacyToken, timeoutMs: 10_000 }),
  ]);

  // 1. Upsert all directory users (reserving their usernames & avatars)
  if (usersRes?.ok) {
    const uData = await usersRes.json().catch(() => null);
    const list = Array.isArray(uData?.users) ? uData.users : [];
    for (const u of list as LegacyUserPayload[]) {
      if (!u?.id || u.id === legacyUserId) continue;
      const saved = await upsertLegacyUser(u, { isPrimaryLogin: false, cache: userCache });
      if (saved) stats.usersSynced++;
    }
  }

  // 2. Upsert all user's conversations (direct, group, channel, saved)
  const convsToSyncMessages: Array<{
    localId: string;
    legacyId: string;
    type: string;
    legacyPinnedId: string | null;
  }> = [];

  if (convsRes?.ok) {
    const cData = await convsRes.json().catch(() => null);
    const list = Array.isArray(cData?.conversations) ? cData.conversations : [];
    for (const c of list as any[]) {
      const legConvId = String(c?.id ?? "").trim();
      if (!legConvId) continue;

      const type =
        c.type === "direct" || c.type === "group" || c.type === "channel" || c.type === "saved"
          ? c.type
          : "group";

      // Ensure peer and members exist locally
      if (c.peerUser?.id) {
        await upsertLegacyUser(c.peerUser, { isPrimaryLogin: false, cache: userCache });
      }
      const memberList = Array.isArray(c.members) ? c.members : [];
      for (const mem of memberList as any[]) {
        const mLegId = mem?.userId || mem?.id;
        if (mLegId && mLegId !== legacyUserId) {
          await upsertLegacyUser(
            {
              id: String(mLegId),
              username: mem.username,
              displayName: mem.displayName,
              avatarUrl: mem.avatarUrl,
              avatarColor: mem.avatarColor,
              statusEmoji: mem.statusEmoji,
              roleTitle: mem.roleTitle,
              lastSeenAt: mem.lastSeenAt,
            },
            { isPrimaryLogin: false, cache: userCache }
          );
        }
      }

      const [existingConv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.legacyId, legConvId))
        .limit(1);

      const avatarUrl = type === "direct" ? null : cleanUploadUrl(c.avatarUrl);
      const avatarColor =
        typeof c.avatarColor === "string" && /^#[0-9a-fA-F]{6}$/.test(c.avatarColor)
          ? c.avatarColor
          : "#C8FF00";
      const lastMsgAt = safeDate(c.lastMessageAt ?? c.lastMessage?.createdAt ?? c.createdAt);
      const createdAt = safeDate(c.createdAt, lastMsgAt);

      let localConvId: string;
      if (existingConv) {
        localConvId = existingConv.id;
        await db
          .update(conversations)
          .set({
            title: type === "saved" ? "Избранное" : String(c.title ?? existingConv.title),
            description: String(c.description ?? existingConv.description ?? ""),
            avatarUrl: avatarUrl ?? existingConv.avatarUrl,
            avatarColor,
            inviteSlug: existingConv.inviteSlug ?? (typeof c.inviteSlug === "string" ? c.inviteSlug : null),
            legacyMemberCount:
              typeof c.memberCount === "number"
                ? Math.max(c.memberCount, existingConv.legacyMemberCount ?? 0)
                : existingConv.legacyMemberCount,
            lastMessageAt:
              lastMsgAt.getTime() > new Date(existingConv.lastMessageAt).getTime()
                ? lastMsgAt
                : existingConv.lastMessageAt,
          })
          .where(eq(conversations.id, localConvId))
          .catch(() => {});
      } else {
        // Avoid duplicate inviteSlug collision
        let slug: string | null =
          typeof c.inviteSlug === "string" && /^[a-zA-Z0-9_-]{4,32}$/.test(c.inviteSlug)
            ? c.inviteSlug.toLowerCase()
            : type === "group" || type === "channel"
              ? generateInviteSlug()
              : null;

        if (slug) {
          const [slugTaken] = await db
            .select({ id: conversations.id })
            .from(conversations)
            .where(eq(conversations.inviteSlug, slug))
            .limit(1);
          if (slugTaken) slug = generateInviteSlug();
        }

        // For saved chat, check if user already has a local saved chat without legacyId
        let reusedSavedId: string | null = null;
        if (type === "saved") {
          const [existingSaved] = await db
            .select({ id: conversations.id })
            .from(conversations)
            .innerJoin(
              conversationMembers,
              eq(conversationMembers.conversationId, conversations.id)
            )
            .where(
              and(
                eq(conversations.type, "saved"),
                eq(conversationMembers.userId, localUserId)
              )
            )
            .limit(1);
          if (existingSaved) {
            reusedSavedId = existingSaved.id;
            await db
              .update(conversations)
              .set({ legacyId: legConvId, lastMessageAt: lastMsgAt })
              .where(eq(conversations.id, reusedSavedId))
              .catch(() => {});
          }
        }

        if (reusedSavedId) {
          localConvId = reusedSavedId;
        } else {
          localConvId = crypto.randomUUID();
          const [ins] = await db
            .insert(conversations)
            .values({
              id: localConvId,
              legacyId: legConvId,
              type,
              title: type === "saved" ? "Избранное" : String(c.title ?? ""),
              description: String(c.description ?? ""),
              avatarUrl,
              avatarColor,
              inviteSlug: slug,
              createdById: c.myRole === "owner" ? localUserId : null,
              legacyMemberCount: typeof c.memberCount === "number" ? c.memberCount : null,
              lastMessageAt: lastMsgAt,
              createdAt,
            })
            .onConflictDoNothing()
            .returning({ id: conversations.id });
          if (ins) {
            localConvId = ins.id;
          } else {
            const [retry] = await db
              .select({ id: conversations.id })
              .from(conversations)
              .where(eq(conversations.legacyId, legConvId))
              .limit(1);
            if (!retry) continue;
            localConvId = retry.id;
          }
        }
      }

      convIdMap.set(legConvId, localConvId);
      stats.conversationsSynced++;

      // Ensure current user membership with exact role, isPinned, isMuted
      const myRole =
        c.myRole === "owner" || c.myRole === "admin" || c.myRole === "member"
          ? c.myRole
          : type === "saved"
            ? "owner"
            : "member";

      const [myExistingMem] = await db
        .select()
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, localConvId),
            eq(conversationMembers.userId, localUserId)
          )
        )
        .limit(1);

      if (!myExistingMem) {
        await db
          .insert(conversationMembers)
          .values({
            id: crypto.randomUUID(),
            conversationId: localConvId,
            userId: localUserId,
            role: myRole,
            isPinned: Boolean(c.isPinned),
            isMuted: Boolean(c.isMuted),
            lastReadAt: new Date(),
          })
          .onConflictDoNothing();
      } else if (
        (myRole === "owner" && myExistingMem.role !== "owner") ||
        (myRole === "admin" && myExistingMem.role === "member")
      ) {
        await db
          .update(conversationMembers)
          .set({ role: myRole })
          .where(eq(conversationMembers.id, myExistingMem.id))
          .catch(() => {});
      }

      // Ensure peer membership for direct chat
      if (type === "direct" && c.peerUser?.id) {
        const peerLocalId = userCache.get(String(c.peerUser.id));
        if (peerLocalId && peerLocalId !== localUserId) {
          await db
            .insert(conversationMembers)
            .values({
              id: crypto.randomUUID(),
              conversationId: localConvId,
              userId: peerLocalId,
              role: "member",
              lastReadAt: lastMsgAt,
            })
            .onConflictDoNothing();
        }
      }

      // Ensure all listed members are linked
      for (const mem of memberList as any[]) {
        const mLegId = String(mem?.userId || mem?.id || "").trim();
        if (!mLegId) continue;
        const mLocalId = userCache.get(mLegId);
        if (!mLocalId || mLocalId === localUserId) continue;
        const mRole =
          mem.role === "owner" || mem.role === "admin" || mem.role === "member"
            ? mem.role
            : "member";
        await db
          .insert(conversationMembers)
          .values({
            id: crypto.randomUUID(),
            conversationId: localConvId,
            userId: mLocalId,
            role: mRole,
            lastReadAt: lastMsgAt,
          })
          .onConflictDoNothing();
      }

      // Cache channel/group cover image quietly in background
      if (avatarUrl) {
        void cacheAvatarIfLocalUpload(avatarUrl, legacyToken, localUserId);
      }

      convsToSyncMessages.push({
        localId: localConvId,
        legacyId: legConvId,
        type,
        legacyPinnedId: c.pinnedMessageId ? String(c.pinnedMessageId) : null,
      });
    }
  }

  // 3. Upsert all discoverable public channels in the network
  if (discoverRes?.ok) {
    const dData = await discoverRes.json().catch(() => null);
    const list = Array.isArray(dData?.channels) ? dData.channels : [];
    for (const ch of list as any[]) {
      const legId = String(ch?.id ?? "").trim();
      if (!legId || convIdMap.has(legId)) continue;
      const [exists] = await db
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.legacyId, legId))
        .limit(1);
      if (exists) {
        convIdMap.set(legId, exists.id);
        continue;
      }
      let slug: string =
        typeof ch.inviteSlug === "string" && /^[a-zA-Z0-9_-]{4,32}$/.test(ch.inviteSlug)
          ? ch.inviteSlug.toLowerCase()
          : generateInviteSlug();
      const [taken] = await db
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.inviteSlug, slug))
        .limit(1);
      if (taken) slug = generateInviteSlug();

      const avatarUrl = cleanUploadUrl(ch.avatarUrl);
      const localId = crypto.randomUUID();
      const [ins] = await db
        .insert(conversations)
        .values({
          id: localId,
          legacyId: legId,
          type: "channel",
          title: String(ch.title ?? "Канал"),
          description: String(ch.description ?? ""),
          avatarUrl,
          avatarColor:
            typeof ch.avatarColor === "string" && /^#[0-9a-fA-F]{6}$/.test(ch.avatarColor)
              ? ch.avatarColor
              : "#C8FF00",
          inviteSlug: slug,
          legacyMemberCount: typeof ch.memberCount === "number" ? ch.memberCount : 0,
        })
        .onConflictDoNothing()
        .returning({ id: conversations.id });
      if (ins) {
        convIdMap.set(legId, ins.id);
        stats.channelsDiscovered++;
        if (avatarUrl) void cacheAvatarIfLocalUpload(avatarUrl, legacyToken, null);
      }
    }
  }

  // 4. Sync messages for conversations (up to 4 in parallel to be fast and gentle)
  for (let i = 0; i < convsToSyncMessages.length; i += 4) {
    const batch = convsToSyncMessages.slice(i, i + 4);
    const counts = await Promise.all(
      batch.map((c) =>
        importConversationMessages(
          c.localId,
          c.legacyId,
          c.type,
          c.legacyPinnedId,
          localUserId,
          legacyToken,
          userCache
        ).catch(() => 0)
      )
    );
    for (const n of counts) stats.messagesImported += n;
  }

  // 5. Import call history
  if (callsRes?.ok) {
    const callData = await callsRes.json().catch(() => null);
    const list = Array.isArray(callData?.calls) ? callData.calls : [];
    for (const cl of list as any[]) {
      const legCallId = String(cl?.id ?? "").trim();
      const legConvId = String(cl?.conversationId ?? "").trim();
      if (!legCallId || !legConvId) continue;
      const localConvId = convIdMap.get(legConvId);
      if (!localConvId) continue;
      const callerLocalId = await resolveLegacyUserId(cl.callerId, cl.caller, userCache);
      if (!callerLocalId) continue;
      const calleeLocalId = cl.calleeId
        ? await resolveLegacyUserId(cl.calleeId, cl.callee, userCache)
        : null;

      await db
        .insert(calls)
        .values({
          id: crypto.randomUUID(),
          legacyId: legCallId,
          conversationId: localConvId,
          callerId: callerLocalId,
          calleeId: calleeLocalId,
          callType: cl.callType === "video" ? "video" : "audio",
          status:
            cl.status === "ended" || cl.status === "declined" || cl.status === "missed"
              ? cl.status
              : "ended",
          durationSec: Math.max(0, Number(cl.durationSec ?? 0)),
          createdAt: safeDate(cl.createdAt),
          endedAt: cl.endedAt ? safeDate(cl.endedAt) : safeDate(cl.createdAt),
        })
        .onConflictDoNothing();
    }
  }

  if (sessionId) {
    await db
      .update(sessions)
      .set({ lastSyncedAt: new Date() })
      .where(eq(sessions.id, sessionId))
      .catch(() => {});
  }

  return stats;
}

export async function syncSingleLegacyConversation(
  localConvId: string,
  legacyConvId: string,
  convType: string,
  localUserId: string,
  legacyToken: string
): Promise<number> {
  const userCache = new Map<string, string>();
  const [me] = await db
    .select({ legacyId: users.legacyId })
    .from(users)
    .where(eq(users.id, localUserId))
    .limit(1);
  if (me?.legacyId) userCache.set(me.legacyId, localUserId);

  return importConversationMessages(
    localConvId,
    legacyConvId,
    convType,
    null,
    localUserId,
    legacyToken,
    userCache
  );
}

export async function fetchLegacyInvite(
  slug: string,
  legacyToken: string
): Promise<InvitePreviewDTO | null> {
  const res = await legacyFetch(`/api/invites/${encodeURIComponent(slug)}`, {
    token: legacyToken,
    timeoutMs: 8_000,
  });
  if (!res || !res.ok) return null;
  const data = await res.json().catch(() => null);
  const inv = data?.invite;
  if (!inv) return null;
  return {
    conversationId: String(inv.conversationId ?? slug),
    type: inv.type === "channel" ? "channel" : "group",
    title: String(inv.title ?? "Чат"),
    description: String(inv.description ?? ""),
    avatarUrl: cleanUploadUrl(inv.avatarUrl),
    avatarColor: typeof inv.avatarColor === "string" ? inv.avatarColor : "#C8FF00",
    memberCount: Number(inv.memberCount ?? 0),
    isMember: Boolean(inv.isMember),
  };
}

export async function joinAndImportLegacyInvite(
  slug: string,
  localUserId: string,
  legacyUserId: string | null,
  legacyToken: string
): Promise<string | null> {
  const res = await legacyFetch(`/api/invites/${encodeURIComponent(slug)}`, {
    method: "POST",
    token: legacyToken,
    timeoutMs: 10_000,
  });
  if (!res || !res.ok) return null;
  const data = await res.json().catch(() => null);
  const legConvId = data?.conversationId ? String(data.conversationId) : null;
  if (!legConvId) return null;

  if (legacyUserId) {
    await syncLegacyAccountData(localUserId, legacyUserId, legacyToken);
  }
  const [local] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.legacyId, legConvId))
    .limit(1);
  return local?.id ?? null;
}

export async function fetchLegacyStatusCount(): Promise<number | null> {
  const res = await legacyFetch("/api/auth/status", { timeoutMs: 4_000 });
  if (!res || !res.ok) return null;
  const data = await res.json().catch(() => null);
  return typeof data?.registeredCount === "number" ? data.registeredCount : null;
}
