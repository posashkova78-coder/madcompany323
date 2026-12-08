import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; notNull: false; default: false }>({
  dataType() {
    return "bytea";
  },
});

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    legacyId: text("legacy_id").unique(),
    username: text("username").notNull().unique(),
    displayName: text("display_name").notNull(),
    roleTitle: text("role_title").notNull().default(""),
    bio: text("bio").notNull().default(""),
    statusEmoji: text("status_emoji"),
    avatarUrl: text("avatar_url"),
    avatarColor: text("avatar_color").notNull().default("#C8FF00"),
    nameFont: text("name_font").notNull().default("default"),
    nameColor: text("name_color"),
    status: text("status").notNull().default("online"),
    allowCalls: boolean("allow_calls").notNull().default(true),
    invitePrivacy: text("invite_privacy").notNull().default("link"), // "link" | "everyone"
    isFounder: boolean("is_founder").notNull().default(false),
    isPremium: boolean("is_premium").notNull().default(false),
    premiumUntil: timestamp("premium_until", { withTimezone: true }),
    isBot: boolean("is_bot").notNull().default(false),
    isBlockedFromBot: boolean("is_blocked_from_bot").notNull().default(false),
    isShadow: boolean("is_shadow").notNull().default(false),
    deviceId: text("device_id"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("users_device_id_idx").on(table.deviceId),
    index("users_username_idx").on(table.username),
  ]
);

export const userBlocks = pgTable(
  "user_blocks",
  {
    id: text("id").primaryKey(),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("user_blocks_unique_idx").on(table.blockerId, table.blockedId),
    index("user_blocks_blocker_idx").on(table.blockerId),
    index("user_blocks_blocked_idx").on(table.blockedId),
  ]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("push_subs_user_idx").on(table.userId)]
);

export const accountCodes = pgTable("account_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  fingerprint: text("fingerprint").notNull(),
  isLegacyMigrated: boolean("is_legacy_migrated").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    legacyTokenEnc: text("legacy_token_enc"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)]
);

export const conversations = pgTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    legacyId: text("legacy_id").unique(),
    type: text("type").notNull(), // "direct" | "group" | "channel" | "saved"
    title: text("title").notNull().default(""),
    description: text("description").notNull().default(""),
    avatarUrl: text("avatar_url"),
    avatarColor: text("avatar_color").notNull().default("#C8FF00"),
    inviteSlug: text("invite_slug").unique(),
    pinnedMessageId: text("pinned_message_id"),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    legacyMemberCount: integer("legacy_member_count"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("conversations_type_idx").on(table.type),
    index("conversations_last_msg_idx").on(table.lastMessageAt),
  ]
);

export const conversationMembers = pgTable(
  "conversation_members",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // "owner" | "admin" | "member"
    isPinned: boolean("is_pinned").notNull().default(false),
    isMuted: boolean("is_muted").notNull().default(false),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull().defaultNow(),
    typingUntil: timestamp("typing_until", { withTimezone: true }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("conv_members_unique_idx").on(table.conversationId, table.userId),
    index("conv_members_user_idx").on(table.userId),
  ]
);

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    legacyId: text("legacy_id").unique(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("text"), // "text" | "image" | "file" | "voice" | "gif" | "sticker" | "poll" | "giveaway" | "call" | "system"
    content: text("content").notNull().default(""),
    attachmentUrl: text("attachment_url"),
    attachmentName: text("attachment_name"),
    attachmentMime: text("attachment_mime"),
    attachmentSize: integer("attachment_size"),
    voiceDurationSec: integer("voice_duration_sec"),
    voiceWaveform: jsonb("voice_waveform").$type<number[] | null>(),
    voiceTranscript: text("voice_transcript"),
    voiceSpeechDraft: text("voice_speech_draft"),
    replyToId: text("reply_to_id"),
    forwardedFromName: text("forwarded_from_name"),
    reactions: jsonb("reactions").$type<Record<string, string[]>>().notNull().default({}),
    viewsCount: integer("views_count").notNull().default(0),
    isEdited: boolean("is_edited").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("messages_conv_created_idx").on(table.conversationId, table.createdAt),
    index("messages_sender_idx").on(table.senderId),
  ]
);

export const giveaways = pgTable(
  "giveaways",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id")
      .notNull()
      .unique()
      .references(() => messages.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conditions: text("conditions").notNull(),
    imageUrl: text("image_url"),
    winnersCount: integer("winners_count").notNull().default(1),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    endsAtLabel: text("ends_at_label").notNull(),
    status: text("status").notNull().default("active"), // "active" | "completed"
    winnerIds: jsonb("winner_ids").$type<string[]>().notNull().default([]),
    resultMessageId: text("result_message_id"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("giveaways_status_ends_idx").on(table.status, table.endsAt),
    index("giveaways_conv_idx").on(table.conversationId),
  ]
);

export const giveawayParticipants = pgTable(
  "giveaway_participants",
  {
    id: text("id").primaryKey(),
    giveawayId: text("giveaway_id")
      .notNull()
      .references(() => giveaways.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("giveaway_part_unique_idx").on(table.giveawayId, table.userId),
    index("giveaway_part_giveaway_idx").on(table.giveawayId),
  ]
);

export const botLogs = pgTable(
  "bot_logs",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    messageId: text("message_id"),
    direction: text("direction").notNull().default("in"), // "in" | "out" | "owner_reply" | "reaction"
    kind: text("kind").notNull().default("text"),
    content: text("content").notNull().default(""),
    attachmentUrl: text("attachment_url"),
    attachmentName: text("attachment_name"),
    detectedReactions: jsonb("detected_reactions").$type<string[]>().notNull().default([]),
    isReadByOwner: boolean("is_read_by_owner").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("bot_logs_conv_idx").on(table.conversationId, table.createdAt),
    index("bot_logs_user_idx").on(table.userId),
    index("bot_logs_unread_idx").on(table.isReadByOwner),
  ]
);

export const messageViews = pgTable(
  "message_views",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("msg_views_unique_idx").on(table.messageId, table.userId)]
);

export const messageComments = pgTable(
  "message_comments",
  {
    id: text("id").primaryKey(),
    legacyId: text("legacy_id").unique(),
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("msg_comments_msg_idx").on(table.messageId, table.createdAt)]
);

export const channelCommentBans = pgTable(
  "channel_comment_bans",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bannedById: text("banned_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("channel_comment_bans_unique_idx").on(table.conversationId, table.userId),
    index("channel_comment_bans_conv_idx").on(table.conversationId),
  ]
);

export const scheduledPosts = pgTable(
  "scheduled_posts",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("text"), // "text" | "image" | "file"
    content: text("content").notNull().default(""),
    attachmentUrl: text("attachment_url"),
    attachmentName: text("attachment_name"),
    attachmentMime: text("attachment_mime"),
    attachmentSize: integer("attachment_size"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    scheduledAtLabel: text("scheduled_at_label").notNull(),
    status: text("status").notNull().default("pending"), // "pending" | "published" | "cancelled"
    publishedMessageId: text("published_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("scheduled_posts_status_at_idx").on(table.status, table.scheduledAt),
    index("scheduled_posts_conv_status_idx").on(table.conversationId, table.status),
  ]
);

export const polls = pgTable("polls", {
  id: text("id").primaryKey(),
  messageId: text("message_id")
    .notNull()
    .unique()
    .references(() => messages.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  options: jsonb("options").$type<Array<{ id: string; text: string }>>().notNull(),
  isAnonymous: boolean("is_anonymous").notNull().default(false),
  allowMultiple: boolean("allow_multiple").notNull().default(false),
  correctOptionId: text("correct_option_id"),
  isClosed: boolean("is_closed").notNull().default(false),
  legacyVoteCounts: jsonb("legacy_vote_counts").$type<Record<string, number> | null>(),
  legacyTotalVoters: integer("legacy_total_voters"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pollVotes = pgTable(
  "poll_votes",
  {
    id: text("id").primaryKey(),
    pollId: text("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    optionId: text("option_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("poll_votes_unique_idx").on(table.pollId, table.optionId, table.userId),
    index("poll_votes_poll_idx").on(table.pollId),
  ]
);

export const calls = pgTable(
  "calls",
  {
    id: text("id").primaryKey(),
    legacyId: text("legacy_id").unique(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    callerId: text("caller_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    calleeId: text("callee_id").references(() => users.id, { onDelete: "set null" }),
    callType: text("call_type").notNull().default("audio"), // "audio" | "video"
    status: text("status").notNull().default("ringing"), // "ringing" | "active" | "ended" | "declined" | "missed"
    durationSec: integer("duration_sec").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    index("calls_conv_idx").on(table.conversationId),
    index("calls_caller_idx").on(table.callerId),
    index("calls_callee_idx").on(table.calleeId),
  ]
);

export const callSignals = pgTable(
  "call_signals",
  {
    id: text("id").primaryKey(),
    callId: text("call_id")
      .notNull()
      .references(() => calls.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    signalType: text("signal_type").notNull(), // "offer" | "answer" | "ice" | "hangup"
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("call_signals_call_idx").on(table.callId, table.createdAt)]
);

export const stories = pgTable(
  "stories",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaType: text("media_type").notNull().default("image"), // "image" | "video" | "text"
    mediaUrl: text("media_url"),
    mediaMime: text("media_mime"),
    caption: text("caption").notNull().default(""),
    bgTheme: text("bg_theme").notNull().default("obsidian-lime"),
    durationSec: integer("duration_sec").notNull().default(6),
    viewsCount: integer("views_count").notNull().default(0),
    reactions: jsonb("reactions").$type<Record<string, string[]>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("stories_expires_idx").on(table.expiresAt),
    index("stories_user_created_idx").on(table.userId, table.createdAt),
  ]
);

export const storyViews = pgTable(
  "story_views",
  {
    id: text("id").primaryKey(),
    storyId: text("story_id")
      .notNull()
      .references(() => stories.id, { onDelete: "cascade" }),
    viewerId: text("viewer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("story_views_unique_idx").on(table.storyId, table.viewerId),
    index("story_views_story_idx").on(table.storyId),
  ]
);

export const uploads = pgTable("uploads", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
