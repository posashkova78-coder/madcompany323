export type UserStatus = "online" | "away" | "busy" | "offline";
export type ConversationType = "direct" | "group" | "channel" | "saved";
export type MemberRole = "owner" | "admin" | "member";
export type MessageKind =
  | "text"
  | "image"
  | "file"
  | "voice"
  | "gif"
  | "sticker"
  | "poll"
  | "giveaway"
  | "call"
  | "system";
export type CallType = "audio" | "video";
export type CallStatus = "ringing" | "active" | "ended" | "declined" | "missed";
export type ChatTheme =
  | "obsidian"
  | "lime-glow"
  | "aurora"
  | "cyber-grid"
  | "deep-space";
export type FontStyle = "system" | "apple" | "android";
export type NameFontStyle =
  | "default"
  | "unbounded"
  | "mono"
  | "apple"
  | "italic"
  | "serif"
  | "oswald"
  | "script"
  | "russo"
  | "neon"
  | "aurora"
  | "gold";
export type InvitePrivacy = "link" | "everyone";

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  roleTitle: string;
  bio: string;
  statusEmoji: string | null;
  avatarUrl: string | null;
  avatarColor: string;
  nameFont: NameFontStyle;
  nameColor: string | null;
  status: UserStatus;
  allowCalls: boolean;
  invitePrivacy: InvitePrivacy;
  isFounder: boolean;
  isPremium: boolean;
  premiumUntil: string | null;
  isBot: boolean;
  isBotOwner: boolean;
  isBlockedFromBot?: boolean;
  isOnline: boolean;
  lastSeenAt: string;
  createdAt: string;
}

export interface InviteCodeMeta {
  fingerprint: string;
  createdAt: string;
  usedAt: string | null;
  isLegacyMigrated?: boolean;
}

export interface ConversationMemberDTO {
  userId: string;
  role: MemberRole;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  avatarColor: string;
  nameFont: NameFontStyle;
  nameColor: string | null;
  isPremium: boolean;
  isBot: boolean;
  status: UserStatus;
  statusEmoji: string | null;
  roleTitle: string;
  lastSeenAt: string;
  isOnline: boolean;
}

export interface LastMessageDTO {
  id: string;
  kind: MessageKind;
  content: string;
  senderId: string;
  senderName: string;
  createdAt: string;
  attachmentName?: string | null;
}

export interface PinnedMessageDTO {
  id: string;
  kind: MessageKind;
  content: string;
  senderName: string;
  attachmentName?: string | null;
}

export interface ConversationDTO {
  id: string;
  type: ConversationType;
  title: string;
  description: string;
  avatarUrl: string | null;
  avatarColor: string;
  inviteSlug: string | null;
  myRole: MemberRole;
  isPinned: boolean;
  isMuted: boolean;
  isBlockedByMe: boolean;
  isBlockedByPeer: boolean;
  unreadCount: number;
  memberCount: number;
  members: ConversationMemberDTO[];
  peerUser: PublicUser | null;
  lastMessage: LastMessageDTO | null;
  lastMessageAt: string;
  pinnedMessageId: string | null;
  pinnedMessage: PinnedMessageDTO | null;
  typingUsers: string[];
  createdAt: string;
}

export interface DiscoverChannelDTO {
  id: string;
  title: string;
  description: string;
  avatarUrl: string | null;
  avatarColor: string;
  memberCount: number;
  isMember: boolean;
  inviteSlug: string | null;
}

export interface PollVoterDTO {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
}

export interface PollOptionDTO {
  id: string;
  text: string;
  votes: number;
  percentage: number;
  voters: PollVoterDTO[];
}

export interface PollDTO {
  id: string;
  question: string;
  options: PollOptionDTO[];
  isAnonymous: boolean;
  allowMultiple: boolean;
  correctOptionId: string | null;
  isClosed: boolean;
  totalVotes: number;
  totalVoters: number;
  myVotes: string[];
}

export interface GiveawayWinnerDTO {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  nameFont: NameFontStyle;
  nameColor: string | null;
  isPremium: boolean;
}

export interface GiveawayDTO {
  id: string;
  messageId: string;
  conversationId: string;
  conditions: string;
  imageUrl: string | null;
  winnersCount: number;
  endsAt: string;
  endsAtLabel: string;
  status: "active" | "completed";
  participantsCount: number;
  isParticipating: boolean;
  winners: GiveawayWinnerDTO[];
  resultMessageId: string | null;
  completedAt: string | null;
}

export interface MessageSenderDTO {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  nameFont: NameFontStyle;
  nameColor: string | null;
  isPremium: boolean;
  isBot: boolean;
  statusEmoji: string | null;
}

export interface MessageReplyDTO {
  id: string;
  content: string;
  kind: MessageKind;
  senderName: string;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  sender: MessageSenderDTO | null;
  kind: MessageKind;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  voiceDurationSec: number | null;
  voiceWaveform: number[] | null;
  voiceTranscript: string | null;
  replyToId: string | null;
  replyTo: MessageReplyDTO | null;
  forwardedFromName: string | null;
  reactions: Record<string, string[]>;
  viewsCount: number;
  commentsCount: number;
  isEdited: boolean;
  poll: PollDTO | null;
  giveaway: GiveawayDTO | null;
  createdAt: string;
}

export interface CommentDTO {
  id: string;
  messageId: string;
  senderId: string;
  content: string;
  createdAt: string;
  sender: MessageSenderDTO;
}

export interface CallDTO {
  id: string;
  conversationId: string;
  conversationTitle: string;
  callerId: string;
  calleeId: string | null;
  callType: CallType;
  status: CallStatus;
  durationSec: number;
  createdAt: string;
  endedAt: string | null;
  caller: PublicUser;
  callee: PublicUser | null;
}

export interface CallSignalDTO {
  id: string;
  callId: string;
  senderId: string;
  signalType: "offer" | "answer" | "ice" | "hangup";
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface InvitePreviewDTO {
  conversationId: string;
  type: "group" | "channel";
  title: string;
  description: string;
  avatarUrl: string | null;
  avatarColor: string;
  memberCount: number;
  isMember: boolean;
}

export interface BlockedUserDTO {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  nameFont: NameFontStyle;
  blockedAt: string;
}

export interface BotLogDTO {
  id: string;
  conversationId: string;
  userId: string;
  messageId: string | null;
  direction: "in" | "out" | "owner_reply" | "reaction";
  kind: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  detectedReactions: string[];
  isReadByOwner: boolean;
  createdAt: string;
}

export interface BotThreadDTO {
  conversationId: string;
  user: PublicUser;
  unreadCount: number;
  totalMessages: number;
  lastLog: BotLogDTO | null;
  updatedAt: string;
}

export interface ChannelCommentBanDTO {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  bannedAt: string;
}

export interface ScheduledPostDTO {
  id: string;
  conversationId: string;
  senderId: string;
  kind: "text" | "image" | "file";
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  scheduledAt: string;
  scheduledAtLabel: string;
  status: "pending" | "published" | "cancelled";
  createdAt: string;
}

export type StoryBgTheme =
  | "obsidian-lime"
  | "aurora"
  | "cyber-cyan"
  | "sunset"
  | "royal-gold"
  | "midnight-rose";

export interface StoryDTO {
  id: string;
  userId: string;
  mediaType: "image" | "video" | "text";
  mediaUrl: string | null;
  mediaMime: string | null;
  caption: string;
  bgTheme: StoryBgTheme;
  durationSec: number;
  viewsCount: number;
  reactions: Record<string, string[]>;
  myReactions: string[];
  isViewedByMe: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface StoryGroupDTO {
  user: PublicUser;
  isMine: boolean;
  hasUnseen: boolean;
  unseenCount: number;
  latestAt: string;
  stories: StoryDTO[];
}

export interface StoryViewerDTO {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  nameFont: NameFontStyle;
  nameColor: string | null;
  isPremium: boolean;
  viewedAt: string;
}
