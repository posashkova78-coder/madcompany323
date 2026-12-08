"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowDown,
  ArrowLeft,
  Ban,
  BarChart3,
  Bell,
  BellOff,
  Bot,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  Film,
  Forward,
  Gift,
  Info,
  Link2,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Paperclip,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldOff,
  Smile,
  Sparkles,
  Sticker,
  Upload,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import { AuthScreen } from "@/components/AuthScreen";
import { BotAdminPanel } from "@/components/BotAdminPanel";
import { Avatar, McLogo } from "@/components/BrandAndAvatar";
import { CallOverlay } from "@/components/CallOverlay";
import { ChannelAdminsModal } from "@/components/ChannelAdminsModal";
import { GiveawayCard, GiveawayModal } from "@/components/GiveawayCardAndModal";
import {
  CreateStoryModal,
  StoriesBar,
  StoryViewerModal,
} from "@/components/StoriesBarAndViewer";
import {
  ChannelCommentsButton,
  type GifItem,
  MediaPicker,
  PhotoPreviewModal,
  ReactionPickerModal,
  type StickerItem,
  StickerOrGifMessage,
} from "@/components/MediaAndReactionPickers";
import { MessageContextMenu } from "@/components/MessageContextMenu";
import {
  type BeforeInstallPromptEvent,
  CommentsModal,
  ForwardModal,
  InviteModal,
  NewChatModal,
  type NewChatMode,
  ProfileModal,
  type ProfileTab,
} from "@/components/Modals";
import { PollCard, PollModal } from "@/components/PollCardAndModal";
import { ScheduledPostModal } from "@/components/ScheduledPostModal";
import {
  FormatToolbar,
  MessagePressable,
  RichComposer,
  type RichComposerHandle,
  RichText,
} from "@/components/RichTextAndComposer";
import { AnimatedEmoji, ModalPortal, StyledName } from "@/components/StyledText";
import { VoicePlayer } from "@/components/VoicePlayer";
import {
  apiFetch,
  clearPendingJoin,
  clearSessionToken,
  compressImage,
  FONT_FAMILY_MAP,
  FONT_STORAGE_KEY,
  formatBytes,
  formatChatDate,
  formatDateDivider,
  formatDuration,
  formatPresence,
  formatTime,
  formatViews,
  getSessionToken,
  PENDING_JOIN_KEY,
  playMessageIncoming,
  pluralMembers,
  pluralSubscribers,
  QUICK_COMPOSER_EMOJIS,
  THEME_STORAGE_KEY,
  VALID_FONTS,
  VALID_THEMES,
  withSessionUrl,
} from "@/lib/client-utils";
import {
  registerServiceWorker,
  syncExistingPushSubscription,
  triggerVibration,
} from "@/lib/pwa";
import {
  PREMIUM_EMOJI_CATEGORIES,
  PREMIUM_EMOJIS,
  PREMIUM_EMOJIS_COUNT,
  type PremiumEmojiCategoryId,
} from "@/lib/premium-emojis";
import {
  hasColorTags,
  SAFE_HEX_COLOR_RE,
  stripFormattingTags,
} from "@/lib/text-format";
import type {
  CallDTO,
  CallType,
  ChannelCommentBanDTO,
  ChatTheme,
  ConversationDTO,
  DiscoverChannelDTO,
  FontStyle,
  InviteCodeMeta,
  MessageDTO,
  PublicUser,
  StoryDTO,
  StoryGroupDTO,
} from "@/lib/types";

type NavSection = "chats" | "calls" | "bot";
type ChatFilter = "all" | "chats" | "channels";

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: { readonly transcript: string };
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    readonly [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function pickVoiceMimeType(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return { mimeType: "", ext: "webm" };
  }
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm" },
    { mimeType: "audio/webm", ext: "webm" },
    { mimeType: "audio/mp4;codecs=mp4a.40.2", ext: "m4a" },
    { mimeType: "audio/mp4", ext: "m4a" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg" },
    { mimeType: "audio/aac", ext: "m4a" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: "", ext: "webm" };
}

function getConversationsSignature(list: ConversationDTO[]): string {
  return list
    .map((c) => {
      const adminSig = c.members
        .filter((m) => m.role !== "member")
        .map((m) => `${m.userId}=${m.role}`)
        .sort()
        .join(",");
      return `${c.id}:${c.title}:${c.unreadCount}:${c.isPinned ? 1 : 0}:${c.isMuted ? 1 : 0}:${c.isBlockedByMe ? 1 : 0}:${c.isBlockedByPeer ? 1 : 0}:${c.myRole}:${c.memberCount}:${c.members.length}:${adminSig}:${c.pinnedMessageId ?? ""}:${c.lastMessage?.id ?? ""}:${c.lastMessage?.content?.slice(0, 24) ?? ""}:${c.typingUsers.join(",")}:${c.peerUser?.status ?? ""}:${c.peerUser?.isPremium ? 1 : 0}:${c.peerUser?.nameFont ?? ""}:${c.peerUser?.nameColor ?? ""}`;
    })
    .join("|");
}

function getMessagesSignature(list: MessageDTO[]): string {
  return list
    .map(
      (m) =>
        `${m.id}:${m.content.length}:${m.isEdited ? 1 : 0}:${m.viewsCount}:${m.commentsCount}:${m.voiceTranscript ? 1 : 0}:${JSON.stringify(m.reactions)}:${m.poll?.totalVotes ?? ""}:${m.poll?.isClosed ? 1 : 0}:${m.giveaway?.participantsCount ?? ""}:${m.giveaway?.status ?? ""}`
    )
    .join("|");
}

export function MessengerApp({
  initialUser,
  initialInviteCodeMeta,
  initialNetworkMemberCount,
  initialHasLegacyLink = false,
  initialConversations = [],
}: {
  initialUser: PublicUser | null;
  initialInviteCodeMeta: InviteCodeMeta | null;
  initialNetworkMemberCount: number;
  initialHasLegacyLink?: boolean;
  initialConversations?: ConversationDTO[];
}) {
  const [user, setUser] = useState<PublicUser | null>(initialUser);
  const [inviteCodeMeta, setInviteCodeMeta] = useState<InviteCodeMeta | null>(
    initialInviteCodeMeta
  );
  const [networkMemberCount, setNetworkMemberCount] = useState<number>(
    initialNetworkMemberCount
  );
  const [hasLegacyLink, setHasLegacyLink] = useState<boolean>(initialHasLegacyLink);

  const [authTab, setAuthTab] = useState<"register" | "login">("register");
  const [authLoginUsername, setAuthLoginUsername] = useState("");
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [chatTheme, setChatTheme] = useState<ChatTheme>("obsidian");
  const [fontStyle, setFontStyle] = useState<FontStyle>("system");
  const [pendingInviteSlug, setPendingInviteSlug] = useState<string | null>(null);
  const [pendingDeepPostId, setPendingDeepPostId] = useState<string | null>(null);
  const [pendingBotThreadId, setPendingBotThreadId] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    null
  );

  // Navigation (top nav & "Люди" removed; unified Bottom Navigation Bar)
  const [navSection, setNavSection] = useState<NavSection>("chats");
  const [chatFilter, setChatFilter] = useState<ChatFilter>("all");
  const [newChatMode, setNewChatMode] = useState<NewChatMode>("direct");
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [discoveredChannels, setDiscoveredChannels] = useState<DiscoverChannelDTO[]>([]);
  const [sidebarExactUsers, setSidebarExactUsers] = useState<PublicUser[]>([]);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const [conversations, setConversations] = useState<ConversationDTO[]>(initialConversations);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [hasMoreMsgs, setHasMoreMsgs] = useState(false);
  const [loadingOlderMsgs, setLoadingOlderMsgs] = useState(false);
  const [loadingConvs, setLoadingConvs] = useState<boolean>(
    Boolean(initialUser) && initialConversations.length === 0
  );
  const [loadingMsgs, setLoadingMsgs] = useState<boolean>(false);
  const [contacts, setContacts] = useState<PublicUser[]>([]);
  const [calls, setCalls] = useState<CallDTO[]>([]);
  const [storyGroups, setStoryGroups] = useState<StoryGroupDTO[]>([]);
  const [activeStoryGroupIdx, setActiveStoryGroupIdx] = useState<number | null>(null);
  const [showCreateStory, setShowCreateStory] = useState(false);
  const [showChannelAdmins, setShowChannelAdmins] = useState(false);
  const [botUnreadCount, setBotUnreadCount] = useState(0);
  const [activeCall, setActiveCall] = useState<{
    call: CallDTO;
    isIncoming: boolean;
    autoAnswer?: boolean;
  } | null>(null);

  // Mutually exclusive modals/overlays (prevents overlapping/bleed-through/duplication)
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showGiveawayModal, setShowGiveawayModal] = useState(false);
  const [scheduledModalTab, setScheduledModalTab] = useState<"create" | "list" | null>(
    null
  );
  const [scheduledCount, setScheduledCount] = useState(0);
  const [commentBans, setCommentBans] = useState<ChannelCommentBanDTO[]>([]);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [mediaPickerTab, setMediaPickerTab] = useState<"gif" | "sticker" | null>(null);
  const [fullReactionMsgId, setFullReactionMsgId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    messageId: string;
    coords: { x: number; y: number };
  } | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab | null>(null);
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);
  const [forwardMsg, setForwardMsg] = useState<MessageDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MessageDTO | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    name: string;
    caption?: string;
  } | null>(null);

  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearch, setChatSearch] = useState("");
  const [showAddMember, setShowAddMember] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [flashedMsgId, setFlashedMsgId] = useState<string | null>(null);

  const [draft, setDraft] = useState("");
  const [activeTextColor, setActiveTextColor] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<MessageDTO | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageDTO | null>(null);
  const [showEmojiPopover, setShowEmojiPopover] = useState(false);
  const [emojiPopoverTab, setEmojiPopoverTab] = useState<"standard" | "premium">(
    "standard"
  );
  const [peCategory, setPeCategory] = useState<"all" | PremiumEmojiCategoryId>("neon");
  const [peSearch, setPeSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Voice recording + live waveform analyser + optional Web Speech draft
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordMimeRef = useRef<{ mimeType: string; ext: string }>({
    mimeType: "audio/webm",
    ext: "webm",
  });
  const waveformSamplesRef = useRef<number[]>([]);
  const analyserCtxRef = useRef<AudioContext | null>(null);
  const analyserTimerRef = useRef<number | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const speechFinalRef = useRef<string>("");
  const speechInterimRef = useRef<string>("");
  const recordingActiveRef = useRef<boolean>(false);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordSecRef = useRef(0);
  const recordStreamRef = useRef<MediaStream | null>(null);

  // Fast client-side message cache + diff signatures + in-flight guards to prevent lag
  const messagesCacheRef = useRef<Map<string, MessageDTO[]>>(new Map());
  const convSigRef = useRef<string>(getConversationsSignature(initialConversations));
  const msgSigRef = useRef<string>("");
  const convPollInFlightRef = useRef<boolean>(false);
  const msgPollInFlightRef = useRef<boolean>(false);

  const sidebarScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<RichComposerHandle | null>(null);
  const photoTapTimerRef = useRef<number | null>(null);

  const lastTypingSentRef = useRef(0);
  const activeConvIdRef = useRef<string | null>(null);
  const authGenRef = useRef(0);
  const lastUsernameRef = useRef(initialUser?.username ?? "");
  const consecutive401Ref = useRef(0);
  const dismissedCallsRef = useRef<Set<string>>(new Set());
  const pendingAutoAnswerCallIdRef = useRef<string | null>(null);

  // Strict double-verified owner check: ONLY server-confirmed @madcompany (never regular users, founders, bots, or shadows)
  const isBotOwner = Boolean(
    user &&
      user.isBotOwner === true &&
      !user.isBot &&
      user.username.trim().toLowerCase() === "madcompany"
  );
  // Guarantee non-owners can NEVER be in the "bot" navigation state under any circumstance
  const currentNav: NavSection =
    navSection === "bot" && !isBotOwner ? "chats" : navSection;

  const closeAllOverlays = useCallback(() => {
    setShowAttachMenu(false);
    setShowEmojiPopover(false);
    setContextMenu(null);
    setMediaPickerTab(null);
    setFullReactionMsgId(null);
    setShowPollModal(false);
    setShowGiveawayModal(false);
    setScheduledModalTab(null);
    setShowCreateStory(false);
    setActiveStoryGroupIdx(null);
    setShowChannelAdmins(false);
    setShowNewChat(false);
    setForwardMsg(null);
    setDeleteTarget(null);
    setCommentsPostId(null);
    setProfileTab(null);
    setLightbox(null);
  }, []);

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  useEffect(() => {
    if (user?.username) lastUsernameRef.current = user.username;
  }, [user?.username]);

  // Apply chosen font family cleanly to document.body so portaled modals inherit it
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.style.fontFamily = FONT_FAMILY_MAP[fontStyle];
  }, [fontStyle]);

  // Cleanup any active microphone/recorder resources on unmount
  useEffect(() => {
    return () => {
      recordingActiveRef.current = false;
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (analyserTimerRef.current) window.clearInterval(analyserTimerRef.current);
      if (analyserCtxRef.current) void analyserCtxRef.current.close().catch(() => {});
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Restore saved theme, font, deep links, and register PWA Service Worker
  useEffect(() => {
    void registerServiceWorker();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    let savedTheme: ChatTheme = "obsidian";
    let savedFont: FontStyle = "system";
    let joinSlug: string | null = null;
    let deepChat: string | null = null;
    let deepPost: string | null = null;
    let deepSection: string | null = null;
    let deepPanel: string | null = null;
    let deepThread: string | null = null;

    try {
      const t = window.localStorage.getItem(THEME_STORAGE_KEY) as ChatTheme | null;
      if (t && VALID_THEMES.includes(t)) savedTheme = t;
    } catch {
      // ignore
    }
    try {
      const f = window.localStorage.getItem(FONT_STORAGE_KEY) as FontStyle | null;
      if (f && VALID_FONTS.includes(f)) savedFont = f;
    } catch {
      // ignore
    }
    try {
      const u = new URL(window.location.href);
      const fromUrl = u.searchParams.get("join")?.trim().toLowerCase();
      if (fromUrl && /^[a-z0-9_-]{4,32}$/.test(fromUrl)) {
        window.sessionStorage.setItem(PENDING_JOIN_KEY, fromUrl);
        joinSlug = fromUrl;
      } else {
        const fromSs = window.sessionStorage.getItem(PENDING_JOIN_KEY)?.trim().toLowerCase();
        if (fromSs && /^[a-z0-9_-]{4,32}$/.test(fromSs)) joinSlug = fromSs;
      }
      deepChat = u.searchParams.get("chat")?.trim() || null;
      deepPost = u.searchParams.get("post")?.trim() || null;
      deepSection = u.searchParams.get("section")?.trim() || null;
      deepPanel = u.searchParams.get("panel")?.trim() || null;
      deepThread = u.searchParams.get("thread")?.trim() || null;
      const deepCall = u.searchParams.get("call")?.trim() || null;
      const deepAction = u.searchParams.get("action")?.trim() || null;
      if (deepCall && deepAction === "answer") {
        pendingAutoAnswerCallIdRef.current = deepCall;
      }
    } catch {
      // ignore
    }

    queueMicrotask(() => {
      if (savedTheme !== "obsidian") setChatTheme(savedTheme);
      if (savedFont !== "system") setFontStyle(savedFont);
      if (joinSlug) setPendingInviteSlug(joinSlug);
      if (deepSection === "calls") setNavSection("calls");
      if (
        deepPanel === "bot" &&
        initialUser?.isBotOwner === true &&
        initialUser.username.toLowerCase() === "madcompany"
      ) {
        setNavSection("bot");
        if (deepThread) setPendingBotThreadId(deepThread);
      }
      if (deepChat) {
        setActiveConvId(deepChat);
        setMobileChatOpen(true);
      }
      if (deepPost) setPendingDeepPostId(deepPost);
    });

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, [initialUser?.isBotOwner, initialUser?.username]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2900);
  }, []);

  const handleThemeChange = useCallback((next: ChatTheme) => {
    setChatTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const handleFontChange = useCallback((next: FontStyle) => {
    setFontStyle(next);
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const verifySessionOrLogout = useCallback(async (gen: number) => {
    if (gen !== authGenRef.current) return;
    consecutive401Ref.current += 1;
    if (consecutive401Ref.current < 2) return;
    try {
      const res = await apiFetch("/api/auth/me");
      if (gen !== authGenRef.current) return;
      if (res.ok) {
        consecutive401Ref.current = 0;
        return;
      }
      if (res.status !== 401) return;
      const body = await res.json().catch(() => null);
      if (body?.code !== "SESSION_INVALID") return;
    } catch {
      return;
    }
    if (gen === authGenRef.current) {
      authGenRef.current += 1;
      consecutive401Ref.current = 0;
      clearSessionToken();
      setNavSection("chats");
      setPendingBotThreadId(null);
      setBotUnreadCount(0);
      setStoryGroups([]);
      setAuthLoginUsername(lastUsernameRef.current);
      setAuthTab("login");
      setAuthNotice("Сессия истекла — войдите по юзернейму и сохранённому коду.");
      setUser(null);
    }
  }, []);

  // Recover session from localStorage token when SSR cookie was missing
  useEffect(() => {
    if (user) return;
    const token = getSessionToken();
    if (!token) return;
    const gen = authGenRef.current;
    let cancelled = false;
    apiFetch("/api/auth/me")
      .then(async (res) => {
        if (cancelled || gen !== authGenRef.current) return;
        if (res.status === 401) {
          if (getSessionToken() === token) clearSessionToken();
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && gen === authGenRef.current && data?.user) {
          consecutive401Ref.current = 0;
          setAuthNotice(null);
          setLoadingConvs(true);
          setUser(data.user);
          setInviteCodeMeta(data.inviteCodeMeta ?? null);
          setNetworkMemberCount(Number(data.networkMemberCount ?? 0));
          setHasLegacyLink(Boolean(data.hasLegacyLink));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  const loadMe = useCallback(async () => {
    const gen = authGenRef.current;
    const res = await apiFetch("/api/auth/me");
    if (gen !== authGenRef.current) return;
    if (res.status === 401) {
      await verifySessionOrLogout(gen);
      return;
    }
    if (!res.ok) return;
    consecutive401Ref.current = 0;
    const data = await res.json();
    if (gen === authGenRef.current && data?.user) {
      setUser(data.user);
      setInviteCodeMeta(data.inviteCodeMeta ?? null);
      setNetworkMemberCount(Number(data.networkMemberCount ?? 0));
      setHasLegacyLink(Boolean(data.hasLegacyLink));
    }
  }, [verifySessionOrLogout]);

  const loadConversations = useCallback(
    async (autoSelectFirst = false) => {
      if (convPollInFlightRef.current && !autoSelectFirst) return;
      convPollInFlightRef.current = true;
      const gen = authGenRef.current;
      try {
      const res = await apiFetch("/api/conversations");
      if (gen !== authGenRef.current) return;
      if (res.status === 401) {
        await verifySessionOrLogout(gen);
        return;
      }
      if (!res.ok) return;
      consecutive401Ref.current = 0;
      const data = await res.json();
      if (gen !== authGenRef.current) return;
      const list: ConversationDTO[] = data.conversations ?? [];
      const nextSig = getConversationsSignature(list);
      if (nextSig !== convSigRef.current || autoSelectFirst) {
        convSigRef.current = nextSig;
        setConversations(list);
      }
      setLoadingConvs(false);
      if (autoSelectFirst && !activeConvIdRef.current && list.length > 0) {
        const preferred = list[0];
        if (preferred && window.innerWidth >= 768) {
          setActiveConvId(preferred.id);
        }
      }
      } finally {
        convPollInFlightRef.current = false;
      }
    },
    [verifySessionOrLogout]
  );

  const loadContacts = useCallback(async () => {
    const res = await apiFetch("/api/users");
    if (!res.ok) return;
    const data = await res.json();
    setContacts(data.users ?? []);
  }, []);

  const loadCalls = useCallback(async () => {
    const res = await apiFetch("/api/calls");
    if (!res.ok) return;
    const data = await res.json();
    setCalls(data.calls ?? []);
    const incoming: CallDTO | null = data.incomingCall ?? null;
    if (incoming && !dismissedCallsRef.current.has(incoming.id)) {
      const autoAnswer = pendingAutoAnswerCallIdRef.current === incoming.id;
      if (autoAnswer) pendingAutoAnswerCallIdRef.current = null;
      setActiveCall((prev) =>
        prev || { call: incoming, isIncoming: true, autoAnswer }
      );
    }
  }, []);

  const loadStories = useCallback(async () => {
    const res = await apiFetch("/api/stories");
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    if (Array.isArray(data?.groups)) {
      setStoryGroups(data.groups);
    }
  }, []);

  const loadBotUnread = useCallback(async () => {
    if (!isBotOwner) return;
    const res = await apiFetch("/api/admin/bot/threads");
    if (!res.ok) return;
    const data = await res.json();
    setBotUnreadCount(Number(data.totalUnread ?? 0));
  }, [isBotOwner]);

  const scrollMessagesToBottom = useCallback((smooth = false) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }, []);

  const loadMessages = useCallback(
    async (convId: string, opts?: { initial?: boolean; poll?: boolean }) => {
      if (opts?.poll && msgPollInFlightRef.current) return;
      if (opts?.poll) msgPollInFlightRef.current = true;
      const cached = messagesCacheRef.current.get(convId);
      if (opts?.initial) {
        if (cached && cached.length > 0) {
          setMessages(cached);
          msgSigRef.current = getMessagesSignature(cached);
          setLoadingMsgs(false);
          window.requestAnimationFrame(() => scrollMessagesToBottom(false));
        } else {
          setLoadingMsgs(true);
        }
      }
      try {
        const qs = opts?.poll ? "?poll=1&limit=100" : "?limit=100";
        const res = await apiFetch(`/api/conversations/${convId}/messages${qs}`);
        if (!res.ok) return;
        const data = await res.json();
        if (activeConvIdRef.current !== convId) return;
        const nextList: MessageDTO[] = data.messages ?? [];
        if (opts?.initial) {
          setHasMoreMsgs(Boolean(data.hasMore));
        }
        const nextSig = getMessagesSignature(nextList);
        if (opts?.poll && nextSig === msgSigRef.current) {
          return;
        }
        setMessages((prev) => {
          const prevLast = prev[prev.length - 1];
          const nextLast = nextList[nextList.length - 1];
          if (
            !opts?.initial &&
            prev.length > 0 &&
            nextList.length > 0 &&
            nextLast &&
            nextLast.id !== prevLast?.id &&
            nextLast.senderId !== user?.id
          ) {
            playMessageIncoming();
          }
          // Preserve older loaded messages if user paged up
          if (opts?.poll && prev.length > nextList.length && nextList.length > 0) {
            const firstNewTime = new Date(nextList[0].createdAt).getTime();
            const newIds = new Set(nextList.map((m) => m.id));
            const older = prev.filter(
              (m) => new Date(m.createdAt).getTime() < firstNewTime && !newIds.has(m.id)
            );
            const merged = [...older, ...nextList];
            messagesCacheRef.current.set(convId, merged);
            msgSigRef.current = getMessagesSignature(nextList);
            return merged;
          }
          messagesCacheRef.current.set(convId, nextList);
          msgSigRef.current = nextSig;
          return nextList;
        });
        if (opts?.initial && (!cached || cached.length === 0)) {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => scrollMessagesToBottom(false));
          });
        }
      } finally {
        if (opts?.poll) msgPollInFlightRef.current = false;
        if (opts?.initial) setLoadingMsgs(false);
      }
    },
    [scrollMessagesToBottom, user?.id]
  );

  const loadOlderMessages = useCallback(async () => {
    if (!activeConvId || loadingOlderMsgs || messages.length === 0) return;
    const oldest = messages[0];
    if (!oldest) return;
    setLoadingOlderMsgs(true);
    try {
      const res = await apiFetch(
        `/api/conversations/${activeConvId}/messages?limit=80&before=${encodeURIComponent(
          oldest.createdAt
        )}`
      );
      if (!res.ok) return;
      const data = await res.json();
      const olderList: MessageDTO[] = data.messages ?? [];
      setHasMoreMsgs(Boolean(data.hasMore));
      if (olderList.length > 0) {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const uniqueOlder = olderList.filter((m) => !seen.has(m.id));
          const merged = [...uniqueOlder, ...prev];
          messagesCacheRef.current.set(activeConvId, merged);
          return merged;
        });
      }
    } finally {
      setLoadingOlderMsgs(false);
    }
  }, [activeConvId, loadingOlderMsgs, messages]);

  // Listen to Service Worker push/click messages for instant refresh & vibration
  useEffect(() => {
    if (!user?.id || typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "MC_PUSH_EVENT") {
        const p = msg.payload ?? {};
        if (p.type === "call") {
          triggerVibration([400, 200, 400, 200, 600]);
          void loadCalls();
        } else {
          void loadConversations(false);
          if (typeof p.tag === "string" && p.tag.startsWith("mc-prem-")) {
            void loadMe();
          }
          if (p.type === "bot") void loadBotUnread();
          if (activeConvIdRef.current && p.conversationId === activeConvIdRef.current) {
            void loadMessages(activeConvIdRef.current);
          }
        }
      } else if (msg.type === "MC_NOTIFICATION_CLICK") {
        const p = msg.payload ?? {};
        if (p.type === "bot" && isBotOwner) {
          setNavSection("bot");
          if (p.conversationId) setPendingBotThreadId(p.conversationId);
          setMobileChatOpen(true);
        } else if (p.type === "call" && p.callId) {
          if (msg.action === "answer") pendingAutoAnswerCallIdRef.current = p.callId;
          void loadCalls();
        } else if (p.conversationId) {
          setNavSection("chats");
          setActiveConvId(p.conversationId);
          setMobileChatOpen(true);
          if (p.messageId) setPendingDeepPostId(p.messageId);
        }
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [isBotOwner, loadBotUnread, loadCalls, loadConversations, loadMe, loadMessages, user?.id]);

  // Initial data load + push sync + live polling when signed in
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const initTimer = window.setTimeout(() => {
      if (!active) return;
      void syncExistingPushSubscription();
      void loadMe();
      void loadConversations(true);
      void loadContacts();
      void loadCalls();
      void loadStories();
      if (isBotOwner) void loadBotUnread();
    }, 0);

    const convTimer = window.setInterval(() => {
      if (!document.hidden) {
        void loadConversations(false);
        void loadCalls();
        if (isBotOwner) void loadBotUnread();
      }
    }, 3200);

    const metaTimer = window.setInterval(() => {
      if (!document.hidden) {
        void loadMe();
        void loadContacts();
        void loadStories();
      }
    }, 14_000);

    return () => {
      active = false;
      window.clearTimeout(initTimer);
      window.clearInterval(convTimer);
      window.clearInterval(metaTimer);
    };
  }, [
    isBotOwner,
    loadBotUnread,
    loadCalls,
    loadContacts,
    loadConversations,
    loadMe,
    loadStories,
    user?.id,
  ]);

  // Poll active conversation messages
  useEffect(() => {
    if (!user?.id || !activeConvId || currentNav === "bot") return;
    let active = true;
    const initTimer = window.setTimeout(() => {
      if (active) void loadMessages(activeConvId, { initial: true });
    }, 0);
    const timer = window.setInterval(() => {
      if (!document.hidden && activeConvIdRef.current === activeConvId) {
        void loadMessages(activeConvId, { poll: true });
      }
    }, 2500);
    return () => {
      active = false;
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [activeConvId, currentNav, loadMessages, user?.id]);

  // Live discover channels & privacy-safe exact @username search when typing in sidebar
  useEffect(() => {
    if (!user?.id || currentNav !== "chats") return;
    const q = sidebarSearch.trim();
    const cleanHandle = q.replace(/^@+/, "").toLowerCase();
    if (!q && chatFilter !== "channels") {
      const clearT = window.setTimeout(() => setSidebarExactUsers([]), 0);
      return () => window.clearTimeout(clearT);
    }
    const controller = new AbortController();
    const t = window.setTimeout(() => {
      apiFetch(`/api/conversations?discover=channels&q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!controller.signal.aborted && Array.isArray(d?.channels)) {
            setDiscoveredChannels(d.channels);
          }
        })
        .catch(() => {});

      if (cleanHandle.length >= 3 && /^[a-z0-9_]{3,28}$/.test(cleanHandle)) {
        apiFetch(`/api/users?q=${encodeURIComponent(cleanHandle)}`, {
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (!controller.signal.aborted && Array.isArray(d?.users)) {
              setSidebarExactUsers(d.users);
            }
          })
          .catch(() => {});
      } else {
        setSidebarExactUsers([]);
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(t);
    };
  }, [chatFilter, currentNav, sidebarSearch, user?.id]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [activeConvId, conversations]
  );

  const botConv = useMemo(
    () => conversations.find((c) => c.type === "direct" && Boolean(c.peerUser?.isBot)) ?? null,
    [conversations]
  );

  const savedConv = useMemo(
    () => conversations.find((c) => c.type === "saved") ?? null,
    [conversations]
  );

  const totalUnread = useMemo(
    () =>
      conversations.reduce(
        (acc, c) => (c.type === "saved" || c.isMuted ? acc : acc + c.unreadCount),
        0
      ),
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const q = sidebarSearch.trim().replace(/^@+/, "").toLowerCase();
    return conversations.filter((c) => {
      if (chatFilter === "chats" && c.type === "channel") return false;
      if (chatFilter === "channels" && c.type !== "channel") return false;
      if (!q) {
        const isBot = c.type === "direct" && Boolean(c.peerUser?.isBot);
        return c.type !== "saved" && !isBot;
      }
      return (
        stripFormattingTags(c.title).toLowerCase().includes(q) ||
        (c.peerUser?.username.toLowerCase().includes(q) ?? false) ||
        stripFormattingTags(c.description).toLowerCase().includes(q)
      );
    });
  }, [chatFilter, conversations, sidebarSearch]);

  const extraDiscoverChannels = useMemo(() => {
    const q = sidebarSearch.trim().replace(/^@+/, "").toLowerCase();
    if (!q && chatFilter !== "channels") return [];
    const myIds = new Set(conversations.map((c) => c.id));
    return discoveredChannels
      .filter((ch) => {
        if (myIds.has(ch.id)) return false;
        if (!q) return true;
        return (
          stripFormattingTags(ch.title).toLowerCase().includes(q) ||
          stripFormattingTags(ch.description).toLowerCase().includes(q)
        );
      })
      .slice(0, 15);
  }, [chatFilter, conversations, discoveredChannels, sidebarSearch]);

  const searchContacts = useMemo(() => {
    const q = sidebarSearch.trim().replace(/^@+/, "").toLowerCase();
    if (!q) return [];
    const base = contacts.filter(
      (u) =>
        stripFormattingTags(u.displayName).toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q)
    );
    const seen = new Set(base.map((u) => u.id));
    for (const u of sidebarExactUsers) {
      if (!seen.has(u.id)) {
        base.push(u);
        seen.add(u.id);
      }
    }
    return base.slice(0, 12);
  }, [contacts, sidebarExactUsers, sidebarSearch]);

  const visibleMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        stripFormattingTags(m.content).toLowerCase().includes(q) ||
        (m.poll?.question.toLowerCase().includes(q) ?? false) ||
        (m.giveaway?.conditions.toLowerCase().includes(q) ?? false) ||
        (m.attachmentName?.toLowerCase().includes(q) ?? false) ||
        (m.sender?.displayName
          ? stripFormattingTags(m.sender.displayName).toLowerCase().includes(q)
          : false)
    );
  }, [chatSearch, messages]);

  // Virtualizer for sidebar conversation list
  // eslint-disable-next-line react-hooks/incompatible-library
  const convVirtualizer = useVirtualizer({
    count: filteredConversations.length,
    getScrollElement: () => sidebarScrollRef.current,
    estimateSize: () => 68,
    overscan: 8,
  });

  // Virtualizer for messages / channel posts feed (dynamic height measurement)
  const msgVirtualizer = useVirtualizer({
    count: visibleMessages.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: (index) => {
      const m = visibleMessages[index];
      if (!m) return 84;
      if (m.kind === "giveaway") return m.attachmentUrl ? 460 : 260;
      if (m.kind === "image" || m.kind === "gif") return 300;
      if (m.kind === "poll") return 240;
      if (m.kind === "sticker") return 180;
      return 92;
    },
    overscan: 8,
  });

  const sharedMedia = useMemo(
    () =>
      messages.filter(
        (m) =>
          (m.kind === "image" || m.kind === "gif" || m.kind === "giveaway") &&
          Boolean(m.attachmentUrl)
      ),
    [messages]
  );

  const sharedFiles = useMemo(
    () => messages.filter((m) => m.kind === "file" && Boolean(m.attachmentUrl)),
    [messages]
  );

  const addableContacts = useMemo(() => {
    if (!activeConv || activeConv.type === "direct" || activeConv.type === "saved") {
      return [];
    }
    const existingIds = new Set(activeConv.members.map((m) => m.userId));
    return contacts.filter((u) => !u.isBot && !existingIds.has(u.id));
  }, [activeConv, contacts]);

  const commentsPost = useMemo(
    () => (commentsPostId ? messages.find((m) => m.id === commentsPostId) ?? null : null),
    [commentsPostId, messages]
  );

  const fullReactionMsg = useMemo(
    () =>
      fullReactionMsgId
        ? messages.find((m) => m.id === fullReactionMsgId) ?? null
        : null,
    [fullReactionMsgId, messages]
  );

  const contextMenuMsg = useMemo(
    () =>
      contextMenu
        ? messages.find((m) => m.id === contextMenu.messageId) ?? null
        : null,
    [contextMenu, messages]
  );

  const jumpToMessage = useCallback(
    (msgId: string) => {
      const idx = visibleMessages.findIndex((m) => m.id === msgId);
      if (idx >= 0) {
        msgVirtualizer.scrollToIndex(idx, { align: "center", behavior: "smooth" });
      } else {
        const el = document.getElementById(`msg-${msgId}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      setFlashedMsgId(msgId);
      window.setTimeout(() => {
        setFlashedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1300);
    },
    [msgVirtualizer, visibleMessages]
  );

  // Jump to deep-linked post once messages load
  useEffect(() => {
    if (!pendingDeepPostId || visibleMessages.length === 0) return;
    if (visibleMessages.some((m) => m.id === pendingDeepPostId)) {
      const target = pendingDeepPostId;
      const t = window.setTimeout(() => {
        jumpToMessage(target);
        setPendingDeepPostId(null);
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [jumpToMessage, pendingDeepPostId, visibleMessages]);

  function selectConversation(id: string) {
    closeAllOverlays();
    if (id !== activeConvId) {
      if (recordingActiveRef.current) cancelVoiceRecording();
      setScheduledCount(0);
      setCommentBans([]);
      const cached = messagesCacheRef.current.get(id) ?? [];
      setMessages(cached);
      msgSigRef.current = cached.length > 0 ? getMessagesSignature(cached) : "";
      setHasMoreMsgs(false);
      setReplyTo(null);
      setEditingMsg(null);
      setShowChatSearch(false);
      setChatSearch("");
      setShowAddMember(false);
      setShowScrollDown(false);
    }
    setActiveConvId(id);
    setNavSection("chats");
    setMobileChatOpen(true);
  }

  async function openSavedMessages() {
    closeAllOverlays();
    if (savedConv) {
      selectConversation(savedConv.id);
      return;
    }
    const res = await apiFetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "saved" }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.conversationId) {
      await loadConversations(false);
      selectConversation(data.conversationId);
    }
  }

  async function openBotConversation() {
    closeAllOverlays();
    const res = await apiFetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "bot" }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.conversationId) {
      await loadConversations(false);
      selectConversation(data.conversationId);
    } else {
      showToast(data.error ?? "Не удалось открыть бота");
    }
  }

  function openNewChat(mode: NewChatMode = "direct") {
    closeAllOverlays();
    setNewChatMode(mode);
    setShowNewChat(true);
    // Fetch contacts asynchronously without blocking UI open
    window.setTimeout(() => {
      void loadContacts();
    }, 0);
  }

  function handlePhotoSingleTap(url: string, name: string, caption?: string) {
    if (photoTapTimerRef.current !== null) {
      window.clearTimeout(photoTapTimerRef.current);
      photoTapTimerRef.current = null;
      return;
    }
    photoTapTimerRef.current = window.setTimeout(() => {
      photoTapTimerRef.current = null;
      setLightbox({ url, name, caption });
    }, 240);
  }

  function openMessageContextMenu(id: string, coords: { x: number; y: number }) {
    if (photoTapTimerRef.current !== null) {
      window.clearTimeout(photoTapTimerRef.current);
      photoTapTimerRef.current = null;
    }
    setShowAttachMenu(false);
    setShowEmojiPopover(false);
    setContextMenu({ messageId: id, coords });
  }

  async function copyWithToast(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast(label);
      } catch {
        showToast("Не удалось скопировать");
      }
    }
  }

  function buildInviteUrl(slug: string): string {
    return `${window.location.origin}/?join=${slug}`;
  }

  function buildMessageLink(conv: ConversationDTO, msgId: string): string {
    if (conv.inviteSlug && (conv.type === "channel" || conv.type === "group")) {
      return `${window.location.origin}/?join=${encodeURIComponent(
        conv.inviteSlug
      )}&chat=${encodeURIComponent(conv.id)}&post=${encodeURIComponent(msgId)}`;
    }
    return `${window.location.origin}/?chat=${encodeURIComponent(
      conv.id
    )}&post=${encodeURIComponent(msgId)}`;
  }

  async function startDirect(targetUserId: string) {
    const res = await apiFetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "direct", targetUserId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Не удалось открыть диалог");
    await loadConversations(false);
    selectConversation(data.conversationId);
  }

  async function createGroup(
    title: string,
    description: string,
    memberIds: string[],
    avatarUrl: string | null
  ) {
    const res = await apiFetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "group", title, description, memberIds, avatarUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Не удалось создать группу");
    await loadConversations(false);
    selectConversation(data.conversationId);
    showToast(
      data.skippedByPrivacyCount > 0
        ? `Группа создана. Часть участников можно пригласить только по ссылке.`
        : `Группа «${stripFormattingTags(title)}» создана`
    );
  }

  async function createChannel(
    title: string,
    description: string,
    memberIds: string[],
    avatarUrl: string | null
  ) {
    const res = await apiFetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "channel", title, description, memberIds, avatarUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Не удалось создать канал");
    await loadConversations(false);
    selectConversation(data.conversationId);
    showToast(
      data.skippedByPrivacyCount > 0
        ? `Канал создан. Часть подписчиков можно пригласить только по ссылке.`
        : `Канал «${stripFormattingTags(title)}» создан`
    );
  }

  async function joinChannel(channelId: string) {
    const res = await apiFetch(`/api/conversations/${channelId}/join`, {
      method: "POST",
    });
    if (!res.ok) throw new Error("Не удалось подписаться на канал");
    await loadConversations(false);
    selectConversation(channelId);
    showToast("Вы подписались на канал");
  }

  async function leaveConversation(conv: ConversationDTO) {
    const res = await apiFetch(`/api/conversations/${conv.id}/join`, {
      method: "DELETE",
    });
    if (res.ok) {
      setShowInfoDrawer(false);
      setActiveConvId(null);
      setMessages([]);
      setMobileChatOpen(false);
      await loadConversations(false);
      showToast(
        conv.type === "channel" ? "Вы отписались от канала" : "Вы вышли из группы"
      );
    } else {
      showToast("Не удалось выйти");
    }
  }

  async function toggleBlockPeer(peer: PublicUser, currentlyBlocked: boolean) {
    if (currentlyBlocked) {
      const res = await apiFetch(`/api/blocks/${encodeURIComponent(peer.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadConversations(false);
        showToast(`@${peer.username} разблокирован`);
      }
    } else {
      const res = await apiFetch("/api/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: peer.id }),
      });
      if (res.ok) {
        await loadConversations(false);
        showToast(`@${peer.username} добавлен в чёрный список`);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error ?? "Не удалось заблокировать");
      }
    }
  }

  async function toggleMemberAdmin(targetUserId: string, currentRole: string) {
    if (!activeConv) return;
    const nextRole = currentRole === "admin" ? "member" : "admin";
    const res = await apiFetch(`/api/conversations/${activeConv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setMemberRole: { userId: targetUserId, role: nextRole } }),
    });
    if (res.ok) {
      await loadConversations(false);
      showToast(
        nextRole === "admin"
          ? "Участник назначен администратором"
          : "Права администратора сняты"
      );
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.error ?? "Не удалось изменить роль");
    }
  }

  async function regenerateInvite(conv: ConversationDTO) {
    const res = await apiFetch(`/api/conversations/${conv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerateInvite: true }),
    });
    if (res.ok) {
      await loadConversations(false);
      showToast("Создана новая ссылка-приглашение");
    } else {
      showToast("Не удалось обновить ссылку");
    }
  }

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeConv) return;
    setUploadingCover(true);
    try {
      const compressed = await compressImage(file, {
        maxDimension: 512,
        quality: 0.9,
        maxRawBytes: 450_000,
      });
      const fd = new FormData();
      fd.append("file", compressed);
      const res = await apiFetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Не удалось загрузить фото");
        return;
      }
      await apiFetch(`/api/conversations/${activeConv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: data.url }),
      });
      await loadConversations(false);
      showToast("Обложка обновлена");
    } finally {
      setUploadingCover(false);
    }
  }

  async function startCall(conversationId: string, callType: CallType) {
    if (activeCall) {
      showToast("Сначала завершите текущий звонок");
      return;
    }
    const res = await apiFetch("/api/calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, callType }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.call) {
      setActiveCall({ call: data.call, isIncoming: false });
      void loadCalls();
      if (activeConvIdRef.current === conversationId) {
        void loadMessages(conversationId);
      }
    } else {
      showToast(data.error ?? "Не удалось начать звонок");
    }
  }

  async function callDirectUser(targetUserId: string, callType: CallType) {
    const res = await apiFetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "direct", targetUserId }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.conversationId) {
      await loadConversations(false);
      selectConversation(data.conversationId);
      await startCall(data.conversationId, callType);
    } else {
      showToast(data.error ?? "Не удалось начать звонок");
    }
  }

  function handleApplyTextColor(hex: string | null) {
    if (!user?.isPremium) {
      showToast("Цветной текст доступен только с MC Premium");
      setProfileTab("premium");
      return;
    }
    const appliedToSelection = composerRef.current?.applyColor(hex) ?? false;
    if (!appliedToSelection) {
      setActiveTextColor(hex && SAFE_HEX_COLOR_RE.test(hex) ? hex.toUpperCase() : null);
    }
  }

  async function sendOrEditMessage(overrideText?: string) {
    if (!activeConvId || sending) return;
    let text = (overrideText ?? draft).trim();
    if (!text && !(editingMsg && editingMsg.kind !== "text" && editingMsg.kind !== "giveaway")) {
      return;
    }
    if (
      user?.isPremium &&
      activeTextColor &&
      SAFE_HEX_COLOR_RE.test(activeTextColor) &&
      text &&
      !hasColorTags(text)
    ) {
      text = `[color=${activeTextColor.toUpperCase()}]${text}[/color]`;
    }
    setSending(true);
    try {
      if (editingMsg) {
        const id = editingMsg.id;
        const res = await apiFetch(`/api/messages/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          showToast(err.error ?? "Не удалось изменить сообщение");
          return;
        }
        const saved = await res.json().catch(() => null);
        const finalContent = saved?.message?.content ?? text;
        setMessages((prev) => {
          const next = prev.map((m) =>
            m.id === id
              ? {
                  ...m,
                  content: finalContent,
                  isEdited: true,
                  giveaway: m.giveaway ? { ...m.giveaway, conditions: finalContent } : null,
                }
              : m
          );
          messagesCacheRef.current.set(activeConvId, next);
          return next;
        });
        setEditingMsg(null);
        setDraft("");
        void loadConversations(false);
        showToast("Изменения сохранены");
        return;
      }

      const res = await apiFetch(`/api/conversations/${activeConvId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "text",
          content: text,
          replyToId: replyTo?.id ?? null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Не удалось отправить сообщение");
        return;
      }
      setDraft("");
      setReplyTo(null);
      setShowEmojiPopover(false);
      // Append message instantaneously without waiting for full refetch
      if (data?.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.message.id)) return prev;
          const next = [...prev, data.message as MessageDTO];
          messagesCacheRef.current.set(activeConvId, next);
          return next;
        });
        window.requestAnimationFrame(() => scrollMessagesToBottom(true));
      }
      // If chatting with bot, fetch bot's immediate reply cleanly
      if (activeConv?.peerUser?.isBot || !data?.message) {
        await loadMessages(activeConvId, { poll: true });
        window.requestAnimationFrame(() => scrollMessagesToBottom(true));
      }
      void loadConversations(false);
    } finally {
      setSending(false);
    }
  }

  async function sendPoll(pollData: {
    question: string;
    options: string[];
    isAnonymous: boolean;
    allowMultiple: boolean;
    correctOptionIndex: number | null;
  }) {
    if (!activeConvId) return;
    const res = await apiFetch(`/api/conversations/${activeConvId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "poll",
        content: pollData.question,
        poll: pollData,
        replyToId: replyTo?.id ?? null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Не удалось отправить опрос");
    setReplyTo(null);
    await loadMessages(activeConvId);
    await loadConversations(false);
    window.requestAnimationFrame(() => scrollMessagesToBottom(true));
  }

  async function sendGiveaway(payload: {
    conditions: string;
    winnersCount: number;
    endsAtText: string;
    imageUrl: string | null;
    tzOffsetMinutes: number;
  }) {
    if (!activeConvId) return;
    const res = await apiFetch(`/api/conversations/${activeConvId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "giveaway",
        content: payload.conditions,
        giveaway: payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Не удалось создать розыгрыш");
    await loadMessages(activeConvId);
    await loadConversations(false);
    showToast("Розыгрыш опубликован!");
    window.requestAnimationFrame(() => scrollMessagesToBottom(true));
  }

  async function participateGiveaway(msgId: string) {
    const res = await apiFetch(`/api/messages/${msgId}/giveaway`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "join" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error ?? "Не удалось участвовать в розыгрыше");
      return;
    }
    if (data.giveaway) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, giveaway: data.giveaway } : m))
      );
    }
    if (data.finalized) {
      showToast(data.message ?? "Итоги розыгрыша подведены!");
      if (activeConvId) await loadMessages(activeConvId);
    } else if (data.alreadyParticipating) {
      showToast("Вы уже участвуете в розыгрыше ✓");
    } else {
      showToast("Вы зарегистрированы в розыгрыше! 🎉");
    }
  }

  async function finalizeGiveawayNow(msgId: string) {
    const res = await apiFetch(`/api/messages/${msgId}/giveaway`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "finalize" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error ?? "Не удалось подвести итоги");
      return;
    }
    showToast("Итоги розыгрыша опубликованы!");
    if (activeConvId) await loadMessages(activeConvId);
    await loadConversations(false);
  }

  async function transcribeVoiceMessage(msgId: string): Promise<string | null> {
    const res = await apiFetch(`/api/messages/${msgId}/transcribe`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data?.code === "PREMIUM_REQUIRED") {
        showToast("Перевод голосовых в текст доступен с MC Premium");
        setProfileTab("premium");
        return null;
      }
      throw new Error(data?.error ?? "Не удалось распознать речь");
    }
    const text = typeof data?.transcript === "string" ? data.transcript : null;
    if (text) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, voiceTranscript: text } : m))
      );
    }
    return text;
  }

  async function sendMediaMessage(
    kind: "gif" | "sticker",
    url: string,
    name: string,
    content: string,
    mime: string
  ) {
    if (!activeConvId) throw new Error("Выберите чат");
    const res = await apiFetch(`/api/conversations/${activeConvId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        content,
        attachmentUrl: url,
        attachmentName: name.slice(0, 180),
        attachmentMime: mime,
        replyToId: replyTo?.id ?? null,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      if (err?.code === "PREMIUM_REQUIRED") {
        closeAllOverlays();
        setProfileTab("premium");
      }
      throw new Error(err.error ?? "Не удалось отправить");
    }
    setReplyTo(null);
    await loadMessages(activeConvId);
    await loadConversations(false);
    window.requestAnimationFrame(() => scrollMessagesToBottom(true));
  }

  async function votePoll(
    msgId: string,
    payload: { optionId?: string; retract?: boolean; close?: boolean }
  ) {
    const res = await apiFetch(`/api/messages/${msgId}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error ?? "Не удалось проголосовать");
      return;
    }
    const data = await res.json();
    if (data.poll) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, poll: data.poll } : m))
      );
    }
  }

  async function uploadAndSendFile(file: File, captionOverride?: string) {
    if (!activeConvId) return;
    setUploadingFile(true);
    try {
      const prepared = (file.type || "").startsWith("image/")
        ? await compressImage(file, {
            maxDimension: 1800,
            quality: 0.88,
            maxRawBytes: 2.8 * 1024 * 1024,
          })
        : file;
      const fd = new FormData();
      fd.append("file", prepared);
      const upRes = await apiFetch("/api/uploads", { method: "POST", body: fd });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok) {
        showToast(upData.error ?? "Не удалось загрузить файл");
        return;
      }
      const isImg =
        String(upData.mimeType).startsWith("image/") &&
        upData.mimeType !== "image/svg+xml";
      const isAudio = String(upData.mimeType).startsWith("audio/");
      const caption = captionOverride !== undefined ? captionOverride : draft.trim();

      const msgRes = await apiFetch(`/api/conversations/${activeConvId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: isImg ? "image" : isAudio ? "voice" : "file",
          content: caption || (isAudio ? "Аудиозапись" : ""),
          attachmentUrl: upData.url,
          attachmentName: upData.filename,
          attachmentMime: upData.mimeType,
          attachmentSize: upData.sizeBytes,
          replyToId: replyTo?.id ?? null,
        }),
      });
      if (!msgRes.ok) {
        const err = await msgRes.json().catch(() => ({}));
        showToast(err.error ?? "Не удалось отправить файл");
        return;
      }
      setDraft("");
      setReplyTo(null);
      setPendingPhoto(null);
      await loadMessages(activeConvId);
      await loadConversations(false);
      window.requestAnimationFrame(() => scrollMessagesToBottom(true));
    } finally {
      setUploadingFile(false);
    }
  }

  function handlePickFile(file: File | undefined | null) {
    if (!file || !activeConvId) return;
    closeAllOverlays();
    if ((file.type || "").startsWith("image/") && file.type !== "image/svg+xml") {
      setPendingPhoto(file);
    } else {
      void uploadAndSendFile(file);
    }
  }

  function stopAnalyser() {
    if (analyserTimerRef.current !== null) {
      window.clearInterval(analyserTimerRef.current);
      analyserTimerRef.current = null;
    }
    if (analyserCtxRef.current) {
      void analyserCtxRef.current.close().catch(() => {});
      analyserCtxRef.current = null;
    }
  }

  async function startVoiceRecording() {
    if (!activeConvId || recording) return;
    closeAllOverlays();
    window.dispatchEvent(
      new CustomEvent("mc:voice-play", { detail: { id: "__mc_recording__" } })
    );
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("Запись голосовых недоступна в этом браузере");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      showToast("Разрешите доступ к микрофону для записи голосовых");
      return;
    }

    recordStreamRef.current = stream;
    recordingActiveRef.current = true;
    recordSecRef.current = 0;
    speechFinalRef.current = "";
    speechInterimRef.current = "";
    waveformSamplesRef.current = [];
    recordChunksRef.current = [];
    setRecordSeconds(0);
    setRecording(true);

    const chosen = pickVoiceMimeType();
    recordMimeRef.current = chosen;

    try {
      const recorder = chosen.mimeType
        ? new MediaRecorder(stream, { mimeType: chosen.mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };
      recorder.start(250);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      setRecording(false);
      showToast("Не удалось запустить запись аудио");
      return;
    }

    recordTimerRef.current = window.setInterval(() => {
      recordSecRef.current += 1;
      setRecordSeconds(recordSecRef.current);
    }, 1000);

    // Sample real microphone amplitude for authentic waveform bars
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) {
        const ctx = new AudioCtor();
        analyserCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        analyserTimerRef.current = window.setInterval(() => {
          analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length;
          const level = Math.max(18, Math.min(98, Math.round((avg / 140) * 100)));
          waveformSamplesRef.current.push(level);
          if (waveformSamplesRef.current.length > 240) {
            waveformSamplesRef.current.shift();
          }
        }, 120);
      }
    } catch {
      // fallback waveform handled on stop
    }

    // Optional live Web Speech draft (skip on iOS where it conflicts with MediaRecorder)
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (!isIos) {
      try {
        const w = window as unknown as {
          SpeechRecognition?: SpeechRecognitionCtor;
          webkitSpeechRecognition?: SpeechRecognitionCtor;
        };
        const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
        if (SpeechCtor) {
          const startRecognizer = () => {
            if (!recordingActiveRef.current) return;
            try {
              const sr = new SpeechCtor();
              sr.lang = "ru-RU";
              sr.continuous = true;
              sr.interimResults = true;
              sr.onresult = (ev) => {
                let finalChunk = "";
                let interimChunk = "";
                for (let i = ev.resultIndex; i < ev.results.length; i++) {
                  const r = ev.results[i];
                  const t = r?.[0]?.transcript ?? "";
                  if (!t) continue;
                  if (r.isFinal) finalChunk += t + " ";
                  else interimChunk += t + " ";
                }
                if (finalChunk.trim()) {
                  speechFinalRef.current = `${speechFinalRef.current} ${finalChunk}`.trim();
                }
                speechInterimRef.current = interimChunk.trim();
              };
              sr.onerror = () => {};
              sr.onend = () => {
                // Auto-restart if browser paused recognition after brief silence while still recording
                if (recordingActiveRef.current) {
                  window.setTimeout(() => {
                    if (recordingActiveRef.current) startRecognizer();
                  }, 120);
                }
              };
              sr.start();
              speechRecRef.current = sr;
            } catch {
              // ignore restart errors
            }
          };
          startRecognizer();
        }
      } catch {
        // ignore if speech recognition unavailable
      }
    }
  }

  function stopSpeechRec() {
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    speechRecRef.current = null;
  }

  function cancelVoiceRecording() {
    recordingActiveRef.current = false;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    stopAnalyser();
    stopSpeechRec();
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    mediaRecorderRef.current = null;
    recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordStreamRef.current = null;
    recordChunksRef.current = [];
    waveformSamplesRef.current = [];
    speechFinalRef.current = "";
    speechInterimRef.current = "";
    setRecording(false);
    setRecordSeconds(0);
  }

  async function stopAndSendVoice() {
    if (!activeConvId || !recording) return;
    recordingActiveRef.current = false;
    const dur = Math.max(1, recordSecRef.current);
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    stopAnalyser();
    setRecording(false);
    setUploadingFile(true);
    // Brief grace window to capture the final spoken phrase cleanly
    if (speechRecRef.current) {
      await new Promise((r) => window.setTimeout(r, 220));
      stopSpeechRec();
    }

    try {
      const recorder = mediaRecorderRef.current;
      const recordedMime =
        recorder?.mimeType || recordMimeRef.current.mimeType || "audio/webm";
      if (recorder && recorder.state !== "inactive") {
        await new Promise<void>((resolve) => {
          const safety = window.setTimeout(resolve, 1500);
          recorder.onstop = () => {
            window.clearTimeout(safety);
            resolve();
          };
          try {
            recorder.requestData();
          } catch {
            // ignore
          }
          try {
            recorder.stop();
          } catch {
            window.clearTimeout(safety);
            resolve();
          }
        });
      }
      mediaRecorderRef.current = null;
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;

      let attachmentUrl: string | null = null;
      const cleanMime = (
        recordChunksRef.current[0]?.type ||
        recordedMime ||
        "audio/webm"
      )
        .split(";")[0]
        .trim()
        .toLowerCase();
      const ext = cleanMime.includes("mp4") || cleanMime.includes("m4a") || cleanMime.includes("aac")
        ? "m4a"
        : cleanMime.includes("ogg")
          ? "ogg"
          : recordMimeRef.current.ext || "webm";
      const fileName = `voice-${dur}s.${ext}`;
      let attachmentMime = cleanMime;
      let attachmentSize = 0;

      if (recordChunksRef.current.length > 0) {
        const blob = new Blob(recordChunksRef.current, { type: cleanMime });
        if (blob.size > 0) {
          const fd = new FormData();
          fd.append("file", new File([blob], fileName, { type: cleanMime }));
          const upRes = await apiFetch("/api/uploads", { method: "POST", body: fd });
          if (upRes.ok) {
            const d = await upRes.json();
            attachmentUrl = d.url;
            attachmentMime = d.mimeType;
            attachmentSize = d.sizeBytes;
          }
        }
      }

      if (!attachmentUrl) {
        showToast("Запись получилась пустой — попробуйте ещё раз");
        return;
      }

      const samples = waveformSamplesRef.current;
      const waveform =
        samples.length >= 6
          ? Array.from({ length: 24 }, (_, idx) => {
              const pos = Math.min(
                samples.length - 1,
                Math.floor((idx / 24) * samples.length)
              );
              return samples[pos];
            })
          : Array.from({ length: 24 }, (_, idx) =>
              Math.round(24 + Math.abs(Math.sin(idx * 0.7 + dur)) * 68)
            );

      const res = await apiFetch(`/api/conversations/${activeConvId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "voice",
          content: "Голосовое сообщение",
          attachmentUrl,
          attachmentName: fileName,
          attachmentMime,
          attachmentSize,
          voiceDurationSec: dur,
          voiceWaveform: waveform,
          voiceSpeechDraft:
            `${speechFinalRef.current} ${speechInterimRef.current}`
              .replace(/\s+/g, " ")
              .trim() || null,
          replyToId: replyTo?.id ?? null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error ?? "Не удалось отправить голосовое");
        return;
      }
      setReplyTo(null);
      await loadMessages(activeConvId, { poll: true });
      void loadConversations(false);
      window.requestAnimationFrame(() => scrollMessagesToBottom(true));
    } finally {
      recordChunksRef.current = [];
      waveformSamplesRef.current = [];
      speechFinalRef.current = "";
      speechInterimRef.current = "";
      setRecordSeconds(0);
      setUploadingFile(false);
    }
  }

  async function toggleReaction(msgId: string, emoji: string) {
    const res = await apiFetch(`/api/messages/${msgId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data?.error) showToast(data.error);
      return;
    }
    if (data.replaced) {
      showToast("Реакция заменена · До 3 реакций с MC Premium");
    }
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, reactions: data.reactions } : m))
    );
  }

  async function confirmDeleteMessage(msg: MessageDTO) {
    setDeleteTarget(null);
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    if (commentsPostId === msg.id) setCommentsPostId(null);
    const res = await apiFetch(`/api/messages/${msg.id}`, { method: "DELETE" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error ?? "Не удалось удалить сообщение");
      if (activeConvId) await loadMessages(activeConvId);
      return;
    }
    showToast("Сообщение удалено");
    await loadConversations(false);
  }

  async function forwardMessageTo(msg: MessageDTO, targetConvId: string) {
    const res = await apiFetch(`/api/conversations/${targetConvId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ forwardFromMessageId: msg.id }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error ?? "Не удалось переслать сообщение");
      return;
    }
    const target = conversations.find((c) => c.id === targetConvId);
    showToast(
      target?.type === "saved"
        ? "Сохранено в «Избранное»"
        : `Переслано в «${stripFormattingTags(target?.title ?? "чат")}»`
    );
    await loadConversations(false);
    if (activeConvId === targetConvId) await loadMessages(targetConvId);
  }

  async function saveMessageToBookmarks(msg: MessageDTO) {
    let targetId = savedConv?.id ?? null;
    if (!targetId) {
      const res = await apiFetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "saved" }),
      });
      targetId = (await res.json().catch(() => ({}))).conversationId ?? null;
    }
    if (targetId) await forwardMessageTo(msg, targetId);
  }

  async function setPinnedMessage(msgId: string | null) {
    if (!activeConv) return;
    const res = await apiFetch(`/api/conversations/${activeConv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinnedMessageId: msgId }),
    });
    if (res.ok) {
      await loadConversations(false);
      showToast(msgId ? "Сообщение закреплено" : "Сообщение откреплено");
    } else {
      showToast("Не удалось закрепить сообщение");
    }
  }

  async function togglePinChat(conv: ConversationDTO) {
    await apiFetch(`/api/conversations/${conv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPinned: !conv.isPinned }),
    });
    await loadConversations(false);
    showToast(conv.isPinned ? "Чат откреплён" : "Чат закреплён");
  }

  async function toggleMuteChat(conv: ConversationDTO) {
    const nextMuted = !conv.isMuted;
    setConversations((prev) =>
      prev.map((c) => (c.id === conv.id ? { ...c, isMuted: nextMuted } : c))
    );
    const res = await apiFetch(`/api/conversations/${conv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isMuted: nextMuted }),
    });
    if (!res.ok) {
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, isMuted: conv.isMuted } : c))
      );
      showToast("Не удалось обновить уведомления");
      return;
    }
    showToast(nextMuted ? "Уведомления отключены" : "Уведомления включены");
    void loadConversations(false);
  }

  async function addMemberToActive(userId: string) {
    if (!activeConv) return;
    const res = await apiFetch(`/api/conversations/${activeConv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addMemberId: userId }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setShowAddMember(false);
      await loadConversations(false);
      await loadMessages(activeConv.id, { poll: true });
      showToast("Участник добавлен");
    } else {
      showToast(data.error ?? "Не удалось добавить участника");
    }
  }

  const handleCommentCountChange = useCallback((messageId: string, count: number) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, commentsCount: count } : m))
    );
  }, []);

  const activeIsChannelAdmin =
    activeConv?.type === "channel" &&
    (activeConv.myRole === "owner" || activeConv.myRole === "admin");

  const loadScheduledCount = useCallback(async (convId: string) => {
    const res = await apiFetch(
      `/api/conversations/${encodeURIComponent(convId)}/scheduled`
    );
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    if (activeConvIdRef.current === convId && Array.isArray(data?.posts)) {
      setScheduledCount(data.posts.length);
    }
  }, []);

  const loadCommentBans = useCallback(async (convId: string) => {
    const res = await apiFetch(
      `/api/conversations/${encodeURIComponent(convId)}/comment-bans`
    );
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    if (activeConvIdRef.current === convId && Array.isArray(data?.bans)) {
      setCommentBans(data.bans);
    }
  }, []);

  useEffect(() => {
    if (!activeConvId || !activeIsChannelAdmin) return;
    const t = window.setTimeout(() => {
      void loadScheduledCount(activeConvId);
    }, 0);
    return () => window.clearTimeout(t);
  }, [activeConvId, activeIsChannelAdmin, loadScheduledCount]);

  useEffect(() => {
    if (!activeConvId || !activeIsChannelAdmin || !showInfoDrawer) return;
    const t = window.setTimeout(() => {
      void loadCommentBans(activeConvId);
    }, 0);
    return () => window.clearTimeout(t);
  }, [activeConvId, activeIsChannelAdmin, loadCommentBans, showInfoDrawer]);

  async function unbanCommenter(convId: string, userId: string, username: string) {
    const res = await apiFetch(
      `/api/conversations/${encodeURIComponent(convId)}/comment-bans/${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setCommentBans((prev) => prev.filter((b) => b.userId !== userId));
      showToast(`@${username} разбанен в комментариях`);
    }
  }

  async function replyToStoryAuthor(
    author: PublicUser,
    text: string,
    story: StoryDTO
  ) {
    const dmRes = await apiFetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "direct", targetUserId: author.id }),
    });
    const dmData = await dmRes.json().catch(() => ({}));
    if (!dmRes.ok || !dmData.conversationId) {
      throw new Error(dmData.error ?? "Не удалось открыть диалог");
    }
    const snippet = stripFormattingTags(story.caption || "").slice(0, 60);
    const quoteLine = snippet
      ? `> Ответ на историю: «${snippet}${story.caption.length > 60 ? "…" : ""}»`
      : "> Ответ на вашу историю";
    const sendRes = await apiFetch(
      `/api/conversations/${encodeURIComponent(dmData.conversationId)}/messages`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "text",
          content: `${quoteLine}\n${text}`,
        }),
      }
    );
    if (!sendRes.ok) {
      throw new Error("Не удалось отправить ответ");
    }
    void loadConversations(false);
  }

  const filteredPremiumEmojis = useMemo(() => {
    const q = peSearch.trim().toLowerCase();
    if (q) return PREMIUM_EMOJIS.filter((p) => p.search.includes(q));
    if (peCategory === "all") return PREMIUM_EMOJIS;
    return PREMIUM_EMOJIS.filter((p) => p.category === peCategory);
  }, [peCategory, peSearch]);

  async function handleLogout(goRegister = false) {
    authGenRef.current += 1;
    consecutive401Ref.current = 0;
    const prevUsername = user?.username ?? "";
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    clearSessionToken();
    closeAllOverlays();
    setNavSection("chats");
    setPendingBotThreadId(null);
    setAuthLoginUsername(goRegister ? "" : prevUsername);
    setAuthNotice(null);
    setAuthTab(goRegister ? "register" : "login");
    setActiveCall(null);
    messagesCacheRef.current.clear();
    convSigRef.current = "";
    msgSigRef.current = "";
    setActiveTextColor(null);
    setConversations([]);
    setMessages([]);
    setContacts([]);
    setCalls([]);
    setStoryGroups([]);
    setActiveConvId(null);
    setShowInfoDrawer(false);
    setMobileChatOpen(false);
    setHasLegacyLink(false);
    setBotUnreadCount(0);
    setUser(null);
  }

  function formatConversationPreview(conv: ConversationDTO): string {
    if (conv.isBlockedByMe) return "🚫 Пользователь заблокирован";
    if (conv.typingUsers.length > 0) {
      return conv.type === "direct"
        ? "печатает..."
        : `${stripFormattingTags(conv.typingUsers[0]).split(" ")[0]} печатает...`;
    }
    const lm = conv.lastMessage;
    if (!lm) {
      return conv.type === "saved" ? "Заметки, фото и файлы" : "Нет сообщений";
    }
    const prefix =
      conv.type === "channel" || conv.type === "saved" || lm.kind === "system"
        ? ""
        : lm.senderId === user?.id
          ? "Вы: "
          : conv.type === "group"
            ? `${stripFormattingTags(lm.senderName).split(" ")[0]}: `
            : "";

    const clean = stripFormattingTags(lm.content, true);
    if (lm.kind === "giveaway") return `${prefix}🎁 Розыгрыш: ${clean || "участвуйте"}`;
    if (lm.kind === "poll") return `${prefix}📊 ${clean || "Опрос"}`;
    if (lm.kind === "voice") return `${prefix}🎙️ Голосовое`;
    if (lm.kind === "gif") return `${prefix}🎞️ GIF-анимация`;
    if (lm.kind === "sticker") return `${prefix}✨ Стикер ${clean}`.trim();
    if (lm.kind === "image") return `${prefix}📷 ${clean || "Фотография"}`;
    if (lm.kind === "file") return `${prefix}📎 ${lm.attachmentName || "Файл"}`;
    if (lm.kind === "call") return `${prefix}📞 ${clean || "Звонок"}`;
    return `${prefix}${clean}`;
  }

  if (!user) {
    return (
      <AuthScreen
        key={`${authTab}:${authLoginUsername}`}
        initialTab={authTab}
        initialLoginUsername={authLoginUsername}
        notice={
          authNotice ??
          (pendingInviteSlug
            ? "Войдите или зарегистрируйтесь, чтобы открыть приглашение в чат / канал"
            : null)
        }
        onAuthComplete={({ user: u, inviteCodeMeta: meta, migratedFromLegacy }) => {
          authGenRef.current += 1;
          consecutive401Ref.current = 0;
          setNavSection("chats");
          setPendingBotThreadId(null);
          setBotUnreadCount(0);
          setAuthNotice(null);
          setLoadingConvs(true);
          setUser(u);
          if (meta) setInviteCodeMeta(meta);
          if (migratedFromLegacy) {
            setHasLegacyLink(true);
            showToast("Аккаунт, чаты и каналы перенесены!");
          }
        }}
      />
    );
  }

  const isChannel = activeConv?.type === "channel";
  const isSaved = activeConv?.type === "saved";
  const isOwner = activeConv?.myRole === "owner";
  const isAdmin =
    activeConv?.myRole === "owner" || activeConv?.myRole === "admin";
  const channelOwnerId =
    activeConv?.members.find((m) => m.role === "owner")?.userId ?? null;
  const canPost =
    Boolean(activeConv) &&
    !(isChannel && activeConv?.myRole === "member") &&
    !activeConv?.isBlockedByMe &&
    !activeConv?.isBlockedByPeer;

  return (
    <div
      className={`h-dvh w-screen overflow-hidden bg-[#06080C] text-[#F2F4F7] flex flex-col md:flex-row relative mc-font-${fontStyle}`}
      style={{ fontFamily: FONT_FAMILY_MAP[fontStyle] }}
      data-chat-font={fontStyle}
    >
      {/* Sidebar — Authentic Liquid Glass */}
      <section
        className={`${
          mobileChatOpen ? "hidden md:flex" : "flex"
        } w-full md:w-[300px] lg:w-[348px] xl:w-[374px] mc-liquid-sidebar border-r border-white/[0.1] flex-col shrink-0 min-h-0 flex-1 md:flex-initial relative`}
      >
        {/* Brand Icon, Messenger Name, User Nickname + Search & Green "+" */}
        <div className="px-3.5 pt-3 pb-2.5 space-y-2.5 shrink-0 mc-safe-top border-b border-white/[0.07]">
          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => {
                closeAllOverlays();
                setProfileTab("profile");
              }}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
              title="Открыть профиль"
            >
              <McLogo size={36} />
              <div className="min-w-0">
                <div className="mc-font-display text-[13px] font-semibold text-white tracking-tight truncate group-hover:text-[#C8FF00] transition-colors">
                  MC: MadCompany
                </div>
                <div className="text-[11px] text-white/55 truncate flex items-center gap-1">
                  <StyledName
                    text={user.displayName}
                    font={user.nameFont}
                    color={user.nameColor}
                    isPremium={user.isPremium}
                    className="text-white/85 font-medium"
                  />
                  <span className="font-mono text-[10px] text-white/40">
                    @{user.username}
                  </span>
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  closeAllOverlays();
                  setProfileTab("profile");
                }}
                className="cursor-pointer transition-transform hover:scale-105"
                title="Профиль"
              >
                <Avatar
                  name={user.displayName}
                  src={user.avatarUrl}
                  color={user.avatarColor}
                  size="sm"
                  status={user.status}
                />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openNewChat("direct");
                }}
                title="Создать чат, группу или канал"
                aria-label="Создать чат, группу или канал"
                className="w-9 h-9 rounded-2xl mc-neon-lime-btn flex items-center justify-center shrink-0 transition-transform active:scale-92 cursor-pointer"
              >
                <Plus className="w-5 h-5 stroke-[2.8]" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder={
                currentNav === "calls"
                  ? "Поиск звонков..."
                  : "Поиск чатов, каналов, @юзернейм..."
              }
              className="w-full pl-10 pr-8 py-2 rounded-2xl mc-liquid-pill focus:border-[#C8FF00]/65 text-xs text-white placeholder:text-white/40 outline-none transition-all"
            />
            {sidebarSearch && (
              <button
                type="button"
                onClick={() => setSidebarSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {currentNav === "chats" && (
            <div className="grid grid-cols-3 p-0.5 rounded-2xl mc-liquid-pill">
              {(
                [
                  { id: "all", label: "Все" },
                  { id: "chats", label: "Чаты" },
                  { id: "channels", label: "Каналы" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setChatFilter(t.id)}
                  className={`py-1.5 rounded-[14px] text-[11px] font-semibold transition-all cursor-pointer ${
                    chatFilter === t.id
                      ? "bg-[#C8FF00]/18 text-[#C8FF00] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                      : "text-white/45 hover:text-white/80"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Telegram-style Stories Bar (Premium can publish, all network users can view) */}
        {currentNav === "chats" && !sidebarSearch.trim() && (
          <StoriesBar
            currentUser={user}
            groups={storyGroups}
            onOpenGroup={(idx) => {
              closeAllOverlays();
              setActiveStoryGroupIdx(idx);
            }}
            onCreateStory={() => {
              closeAllOverlays();
              if (!user.isPremium) {
                showToast("Публикация историй доступна только с MC Premium");
                setProfileTab("premium");
                return;
              }
              setShowCreateStory(true);
            }}
            onRequirePremium={() => {
              closeAllOverlays();
              showToast("Публикация историй доступна только с MC Premium");
              setProfileTab("premium");
            }}
          />
        )}

        {/* Scrollable Virtualized Sidebar List */}
        <div
          ref={sidebarScrollRef}
          className="flex-1 overflow-y-auto mc-scroll px-2 pt-1.5 pb-24 space-y-1"
        >
          {currentNav === "chats" ? (
            <>
              {/* #1 Always-at-Top Official Bot (@mc_bot) Row */}
              {!sidebarSearch.trim() && chatFilter !== "channels" && (
                <button
                  type="button"
                  onClick={() => {
                    if (botConv) selectConversation(botConv.id);
                    else void openBotConversation();
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all cursor-pointer ${
                    botConv && botConv.id === activeConvId
                      ? "mc-liquid-row-active"
                      : "bg-white/[0.035] hover:bg-white/[0.075] border border-[#C8FF00]/22"
                  }`}
                >
                  <Avatar name="MC PREMIUM" size="md" isBot status="online" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <StyledName
                        text="MC PREMIUM"
                        isBot
                        className="text-sm font-semibold text-white"
                      />
                      <span className="flex items-center gap-1 shrink-0">
                        <Pin className="w-3 h-3 text-[#C8FF00]/75 rotate-45" />
                        {botConv?.lastMessage && (
                          <span className="text-[10px] font-mono text-white/45 tabular-nums">
                            {formatChatDate(botConv.lastMessage.createdAt)}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-white/55 truncate">
                        {botConv?.lastMessage
                          ? formatConversationPreview(botConv)
                          : "Оплата подписки MC Premium — 199 рублей 💎"}
                      </p>
                      {botConv && botConv.unreadCount > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#C8FF00] text-[#0A0C0F] text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0">
                          {botConv.unreadCount > 99 ? "99+" : botConv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              )}

              {/* #2 Pinned Saved Messages Row */}
              {!sidebarSearch.trim() && chatFilter !== "channels" && (
                <button
                  type="button"
                  onClick={() => void openSavedMessages()}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all cursor-pointer ${
                    isSaved
                      ? "mc-liquid-row-active"
                      : "hover:bg-white/[0.06] border border-transparent"
                  }`}
                >
                  <Avatar name="Избранное" size="md" isSaved />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        Избранное
                      </span>
                      {savedConv?.lastMessage && (
                        <span className="text-[10px] font-mono text-white/40 shrink-0 tabular-nums">
                          {formatChatDate(savedConv.lastMessage.createdAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-white/45 truncate mt-0.5">
                      {savedConv?.lastMessage
                        ? formatConversationPreview(savedConv)
                        : "Ваши заметки и файлы"}
                    </p>
                  </div>
                </button>
              )}

              {loadingConvs && conversations.length === 0 ? (
                <div className="space-y-2 p-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-16 rounded-2xl mc-skeleton" />
                  ))}
                </div>
              ) : filteredConversations.length > 0 ? (
                <div
                  style={{
                    height: `${convVirtualizer.getTotalSize()}px`,
                    width: "100%",
                    position: "relative",
                  }}
                >
                  {convVirtualizer.getVirtualItems().map((vItem) => {
                    const conv = filteredConversations[vItem.index];
                    if (!conv) return null;
                    const selected = conv.id === activeConvId;
                    return (
                      <div
                        key={conv.id}
                        data-index={vItem.index}
                        ref={convVirtualizer.measureElement}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          transform: `translateY(${vItem.start}px)`,
                        }}
                        className="py-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => selectConversation(conv.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all cursor-pointer ${
                            selected
                              ? "mc-liquid-row-active"
                              : "hover:bg-white/[0.06] border border-transparent"
                          }`}
                        >
                          <Avatar
                            name={conv.title}
                            src={conv.avatarUrl}
                            color={conv.avatarColor}
                            size="md"
                            isGroup={conv.type === "group"}
                            isChannel={conv.type === "channel"}
                            isSaved={conv.type === "saved"}
                            isBot={conv.peerUser?.isBot}
                            status={
                              conv.type === "direct" && !conv.isBlockedByMe
                                ? conv.peerUser?.status
                                : null
                            }
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 min-w-0">
                                {conv.type === "channel" && (
                                  <Megaphone className="w-3 h-3 text-[#C8FF00] shrink-0" />
                                )}
                                <StyledName
                                  text={conv.title}
                                  font={conv.peerUser?.nameFont}
                                  color={conv.peerUser?.nameColor}
                                  isPremium={conv.peerUser?.isPremium}
                                  isBot={conv.peerUser?.isBot}
                                  className="text-sm font-medium text-white"
                                />
                                {conv.type === "direct" &&
                                  conv.peerUser?.statusEmoji &&
                                  !conv.peerUser?.isBot && (
                                    <span className="text-xs shrink-0">
                                      {conv.peerUser.statusEmoji}
                                    </span>
                                  )}
                                {conv.isMuted && (
                                  <BellOff className="w-3 h-3 text-white/30 shrink-0" />
                                )}
                              </span>
                              <span className="text-[10px] font-mono text-white/40 shrink-0 tabular-nums">
                                {formatChatDate(conv.lastMessageAt)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <span
                                className={`text-xs truncate ${
                                  conv.isBlockedByMe
                                    ? "text-[#FF8591]"
                                    : conv.typingUsers.length > 0
                                      ? "text-[#C8FF00]"
                                      : "text-white/45"
                                }`}
                              >
                                {formatConversationPreview(conv)}
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {conv.isPinned && (
                                  <Pin className="w-3 h-3 text-white/35 rotate-45" />
                                )}
                                {conv.unreadCount > 0 && (
                                  <span
                                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                                      conv.isMuted
                                        ? "bg-white/15 text-white/75"
                                        : "bg-[#C8FF00] text-[#0A0C0F]"
                                    }`}
                                  >
                                    {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                                  </span>
                                )}
                              </span>
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                !sidebarSearch.trim() && (
                  <div className="px-4 py-8 text-center">
                    <p className="text-xs text-white/50">
                      {chatFilter === "channels"
                        ? "Каналов пока нет"
                        : "Нажмите зелёный «+», чтобы создать чат, группу или канал"}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => openNewChat("channel")}
                        className="px-3 py-1.5 rounded-xl bg-[#C8FF00]/15 hover:bg-[#C8FF00]/25 text-[#C8FF00] text-xs font-semibold cursor-pointer"
                      >
                        + Канал
                      </button>
                      <button
                        type="button"
                        onClick={() => void openBotConversation()}
                        className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/80 text-xs cursor-pointer"
                      >
                        Написать боту
                      </button>
                    </div>
                  </div>
                )
              )}

              {/* Discoverable Channels */}
              {extraDiscoverChannels.length > 0 && (
                <div className="pt-3 mt-2 border-t border-white/[0.07]">
                  <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    Каналы сети
                  </div>
                  {extraDiscoverChannels.map((ch) => (
                    <div
                      key={ch.id}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl hover:bg-white/[0.04]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={ch.title}
                          src={ch.avatarUrl}
                          color={ch.avatarColor}
                          size="sm"
                          isChannel
                        />
                        <div className="min-w-0">
                          <StyledName
                            text={ch.title}
                            className="text-xs font-semibold text-white"
                          />
                          <div className="text-[10px] text-white/45">
                            {pluralSubscribers(ch.memberCount)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void joinChannel(ch.id).catch(() =>
                            showToast("Не удалось открыть канал")
                          )
                        }
                        className="px-2.5 py-1 rounded-lg mc-neon-lime-btn text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        {ch.isMember ? "Открыть" : "Вступить"}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick @username Search results */}
              {sidebarSearch.trim() && searchContacts.length > 0 && (
                <div className="pt-3 mt-2 border-t border-white/[0.07]">
                  <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    Поиск по @юзернейму
                  </div>
                  {searchContacts.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl hover:bg-white/[0.04]"
                    >
                      <button
                        type="button"
                        onClick={() => void startDirect(u.id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Avatar
                          name={u.displayName}
                          src={u.avatarUrl}
                          color={u.avatarColor}
                          size="sm"
                          isBot={u.isBot}
                          status={u.status}
                        />
                        <div className="min-w-0">
                          <StyledName
                            text={u.displayName}
                            font={u.nameFont}
                            color={u.nameColor}
                            isPremium={u.isPremium}
                            isBot={u.isBot}
                            className="text-xs font-medium text-white"
                          />
                          <div className="text-[10px] font-mono text-white/40 truncate">
                            @{u.username}
                          </div>
                        </div>
                      </button>
                      {u.allowCalls && !u.isBot && (
                        <button
                          type="button"
                          onClick={() => void callDirectUser(u.id, "audio")}
                          className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-[#C8FF00]/20 text-white/65 hover:text-[#C8FF00] flex items-center justify-center cursor-pointer"
                          title="Позвонить"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {sidebarSearch.trim() &&
                filteredConversations.length === 0 &&
                extraDiscoverChannels.length === 0 &&
                searchContacts.length === 0 && (
                  <div className="py-10 text-center text-xs text-white/40">
                    Ничего не найдено
                  </div>
                )}
            </>
          ) : currentNav === "calls" ? (
            calls.length === 0 ? (
              <div className="py-14 px-4 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
                  <PhoneCall className="w-5 h-5 text-[#C8FF00]/70" />
                </div>
                <p className="text-xs font-medium text-white/60">
                  История звонков пока пуста
                </p>
                <p className="text-[11px] text-white/35">
                  Начните аудио- или видеозвонок из любого диалога или группы
                </p>
              </div>
            ) : (
              calls
                .filter((c) => {
                  const q = sidebarSearch.trim().toLowerCase();
                  if (!q) return true;
                  return stripFormattingTags(c.conversationTitle)
                    .toLowerCase()
                    .includes(q);
                })
                .map((c) => {
                  const outgoing = c.callerId === user.id;
                  const peer = outgoing ? c.callee : c.caller;
                  const missed = c.status === "missed" || c.status === "declined";
                  const statusSuffix =
                    c.status === "declined"
                      ? " · отклонён"
                      : c.status === "active" || c.status === "ringing"
                        ? " · идёт"
                        : c.status === "missed"
                          ? " · пропущен"
                          : c.durationSec > 0
                            ? ` · ${formatDuration(c.durationSec)}`
                            : "";
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-2xl hover:bg-white/[0.05] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={c.conversationTitle}
                          src={peer?.avatarUrl}
                          color={peer?.avatarColor ?? "#C8FF00"}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-medium truncate ${
                              missed && !outgoing ? "text-[#FF8591]" : "text-white"
                            }`}
                          >
                            <StyledName
                              text={c.conversationTitle}
                              font={peer?.nameFont}
                              color={peer?.nameColor}
                              isPremium={peer?.isPremium}
                            />
                          </div>
                          <div className="flex items-center gap-1 text-[11px] text-white/45">
                            {missed && !outgoing ? (
                              <PhoneMissed className="w-3 h-3 text-[#FF4D5E]" />
                            ) : outgoing ? (
                              <PhoneOutgoing className="w-3 h-3 text-[#C8FF00]" />
                            ) : (
                              <PhoneIncoming className="w-3 h-3 text-[#22E58B]" />
                            )}
                            <span>
                              {c.callType === "video" ? "Видео" : "Аудио"}
                              {statusSuffix}
                            </span>
                            <span className="font-mono text-[10px] ml-1">
                              {formatChatDate(c.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void startCall(c.conversationId, "audio")}
                          className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-[#C8FF00]/20 text-white/70 hover:text-[#C8FF00] flex items-center justify-center cursor-pointer"
                          title="Аудиозвонок"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void startCall(c.conversationId, "video")}
                          className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-[#C8FF00]/20 text-white/70 hover:text-[#C8FF00] flex items-center justify-center cursor-pointer"
                          title="Видеозвонок"
                        >
                          <Video className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
            )
          ) : isBotOwner && currentNav === "bot" ? (
            <div className="p-4 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#C8FF00]/18 text-[#C8FF00] flex items-center justify-center mx-auto">
                <Bot className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-white">
                Панель контроля MC PREMIUM
              </div>
              <p className="text-xs text-white/50">
                Все обращения пользователей к боту и выдача Premium открыты в основной области.
              </p>
              <button
                type="button"
                onClick={() => setMobileChatOpen(true)}
                className="md:hidden px-4 py-2 rounded-xl mc-neon-lime-btn text-xs font-bold cursor-pointer"
              >
                Открыть диалоги бота
              </button>
            </div>
          ) : null}
        </div>

        {/* Floating Liquid Glass Bottom Navigation Bar (Чаты · Звонки · [Бот] · Настройки) */}
        <div className="absolute inset-x-0 bottom-0 px-3 pt-2 mc-safe-bottom pointer-events-none z-20">
          <nav
            aria-label="Основная навигация"
            className={`pointer-events-auto mc-liquid-dock rounded-[26px] p-1.5 grid ${
              isBotOwner ? "grid-cols-4" : "grid-cols-3"
            } gap-1`}
          >
            <button
              type="button"
              onClick={() => {
                setNavSection("chats");
              }}
              className={`relative py-2 rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-all cursor-pointer ${
                currentNav === "chats"
                  ? "mc-neon-lime-btn"
                  : "text-white/65 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Чаты</span>
              {totalUnread > 0 && currentNav !== "chats" && (
                <span className="absolute top-1 right-3 min-w-[16px] h-[16px] px-1 rounded-full bg-[#C8FF00] text-[#0A0C0F] text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                  {totalUnread > 99 ? "99+" : totalUnread}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setNavSection("calls");
                setMobileChatOpen(false);
              }}
              className={`relative py-2 rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-all cursor-pointer ${
                currentNav === "calls"
                  ? "mc-neon-lime-btn"
                  : "text-white/65 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <PhoneCall className="w-4 h-4" />
              <span>Звонки</span>
            </button>

            {isBotOwner && (
              <button
                type="button"
                data-owner-bot-tab="true"
                onClick={() => {
                  if (!isBotOwner) return;
                  setNavSection("bot");
                  setMobileChatOpen(true);
                }}
                className={`relative py-2 rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-all cursor-pointer ${
                  currentNav === "bot"
                    ? "mc-neon-lime-btn"
                    : "text-white/65 hover:text-white hover:bg-white/[0.08]"
                }`}
              >
                <Bot className="w-4 h-4" />
                <span>Бот</span>
                {botUnreadCount > 0 && currentNav !== "bot" && (
                  <span className="absolute top-1 right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF4D5E] text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                    {botUnreadCount > 99 ? "99+" : botUnreadCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                closeAllOverlays();
                setProfileTab("profile");
              }}
              className="relative py-2 rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-white/65 hover:text-white hover:bg-white/[0.08] transition-all cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              <span>Настройки</span>
            </button>
          </nav>
        </div>
      </section>

      {/* Main Content Area (Bot Owner Panel ONLY for verified @madcompany OR Chat/Channel Canvas) */}
      {currentNav === "bot" && isBotOwner ? (
        <main
          className={`${
            mobileChatOpen ? "flex" : "hidden md:flex"
          } flex-1 min-w-0 min-h-0 flex-col relative`}
        >
          <div className="md:hidden px-3 py-2 bg-[#0B0F17] border-b border-white/[0.07] flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileChatOpen(false);
                setNavSection("chats");
              }}
              className="inline-flex items-center gap-1.5 text-xs text-white/75 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              К чатам
            </button>
          </div>
          <BotAdminPanel
            currentUser={user}
            initialThreadId={pendingBotThreadId}
            onUnreadChange={setBotUnreadCount}
            onToast={showToast}
          />
        </main>
      ) : (
        <main
          className={`${
            mobileChatOpen ? "flex" : "hidden md:flex"
          } flex-1 min-w-0 min-h-0 flex-col relative mc-theme-${chatTheme}`}
          onDragOver={(e) => {
            if (!activeConv || !canPost) return;
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node)) return;
            setIsDraggingFile(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            if (!activeConv || !canPost) return;
            const f = e.dataTransfer.files?.[0];
            if (f) handlePickFile(f);
          }}
        >
          {isDraggingFile && (
            <div className="absolute inset-0 z-30 bg-[#0A0C0F]/85 backdrop-blur-md border-2 border-dashed border-[#C8FF00] m-3 rounded-3xl flex flex-col items-center justify-center gap-2 pointer-events-none">
              <Upload className="w-10 h-10 text-[#C8FF00]" />
              <div className="text-base font-semibold text-white">
                Отпустите, чтобы отправить
              </div>
              <div className="text-xs text-white/50">
                Фото отправятся в оригинальных пропорциях без обрезки
              </div>
            </div>
          )}

          {activeConv ? (
            <>
              {/* Liquid Glass Chat Header */}
              <header className="px-3 sm:px-5 py-2.5 mc-liquid-surface border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0 z-10 mc-safe-top">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileChatOpen(false)}
                    className="md:hidden w-9 h-9 rounded-xl hover:bg-white/10 text-white/80 flex items-center justify-center cursor-pointer shrink-0"
                    title="Назад"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInfoDrawer((v) => !v)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                  >
                    <Avatar
                      name={activeConv.title}
                      src={activeConv.avatarUrl}
                      color={activeConv.avatarColor}
                      size="md"
                      isGroup={activeConv.type === "group"}
                      isChannel={activeConv.type === "channel"}
                      isSaved={activeConv.type === "saved"}
                      isBot={activeConv.peerUser?.isBot}
                      status={
                        activeConv.type === "direct" && !activeConv.isBlockedByMe
                          ? activeConv.peerUser?.status
                          : null
                      }
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isChannel && (
                          <Megaphone className="w-3.5 h-3.5 text-[#C8FF00] shrink-0" />
                        )}
                        <h2 className="text-sm font-semibold text-white truncate group-hover:text-[#C8FF00] transition-colors flex items-center gap-1">
                          <StyledName
                            text={activeConv.title}
                            font={activeConv.peerUser?.nameFont}
                            color={activeConv.peerUser?.nameColor}
                            isPremium={activeConv.peerUser?.isPremium}
                            isBot={activeConv.peerUser?.isBot}
                          />
                          {activeConv.type === "direct" &&
                            activeConv.peerUser?.statusEmoji &&
                            !activeConv.peerUser?.isBot && (
                              <span>{activeConv.peerUser.statusEmoji}</span>
                            )}
                        </h2>
                      </div>
                      <div className="text-[11px] text-white/45 truncate">
                        {activeConv.isBlockedByMe ? (
                          <span className="text-[#FF8591]">Заблокирован вами</span>
                        ) : activeConv.typingUsers.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[#C8FF00]">
                            <span>
                              {activeConv.type === "direct"
                                ? "печатает"
                                : `${
                                    stripFormattingTags(activeConv.typingUsers[0]).split(
                                      " "
                                    )[0]
                                  } печатает`}
                            </span>
                            <span className="inline-flex gap-0.5">
                              <span className="w-1 h-1 rounded-full bg-[#C8FF00] mc-typing-dot" />
                              <span
                                className="w-1 h-1 rounded-full bg-[#C8FF00] mc-typing-dot"
                                style={{ animationDelay: "0.2s" }}
                              />
                              <span
                                className="w-1 h-1 rounded-full bg-[#C8FF00] mc-typing-dot"
                                style={{ animationDelay: "0.4s" }}
                              />
                            </span>
                          </span>
                        ) : isSaved ? (
                          "Личное облако · видно только вам"
                        ) : isChannel ? (
                          pluralSubscribers(activeConv.memberCount)
                        ) : activeConv.type === "group" ? (
                          pluralMembers(activeConv.memberCount)
                        ) : activeConv.peerUser?.isBot ? (
                          <span className="text-[#C8FF00]">бот оплаты · 199 рублей</span>
                        ) : activeConv.peerUser ? (
                          <span
                            className={
                              activeConv.peerUser.isOnline ? "text-[#22E58B]" : ""
                            }
                          >
                            {formatPresence(
                              activeConv.peerUser.lastSeenAt,
                              activeConv.peerUser.status,
                              activeConv.peerUser.isOnline
                            )}
                          </span>
                        ) : (
                          ""
                        )}
                      </div>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  {activeConv.inviteSlug &&
                    (activeConv.type === "group" || activeConv.type === "channel") && (
                      <button
                        type="button"
                        onClick={() =>
                          void copyWithToast(
                            buildInviteUrl(activeConv.inviteSlug!),
                            "Ссылка-приглашение скопирована!"
                          )
                        }
                        title="Скопировать ссылку-приглашение"
                        className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-[#C8FF00]/15 text-xs text-white/80 hover:text-[#C8FF00] border border-white/[0.08] transition-colors cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Пригласить</span>
                      </button>
                    )}

                  {(activeConv.type === "direct" || activeConv.type === "group") &&
                    !activeConv.peerUser?.isBot &&
                    !activeConv.isBlockedByMe && (
                      <>
                        <button
                          type="button"
                          onClick={() => void startCall(activeConv.id, "audio")}
                          title="Аудиозвонок"
                          className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-white/70 hover:text-[#C8FF00] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Phone className="w-[18px] h-[18px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void startCall(activeConv.id, "video")}
                          title="Видеозвонок"
                          className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-white/70 hover:text-[#C8FF00] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Video className="w-[18px] h-[18px]" />
                        </button>
                      </>
                    )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowChatSearch((v) => !v);
                      setChatSearch("");
                    }}
                    title="Поиск в чате"
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      showChatSearch
                        ? "bg-[#C8FF00]/18 text-[#C8FF00]"
                        : "hover:bg-white/[0.08] text-white/70 hover:text-white"
                    }`}
                  >
                    <Search className="w-[18px] h-[18px]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowInfoDrawer((v) => !v)}
                    title="Информация"
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      showInfoDrawer
                        ? "bg-[#C8FF00]/18 text-[#C8FF00]"
                        : "hover:bg-white/[0.08] text-white/70 hover:text-white"
                    }`}
                  >
                    <Info className="w-[18px] h-[18px]" />
                  </button>
                </div>
              </header>

              {/* In-chat Search Bar */}
              {showChatSearch && (
                <div className="px-4 py-2 mc-liquid-surface border-b border-white/[0.07] flex items-center gap-2 shrink-0">
                  <Search className="w-4 h-4 text-[#C8FF00] shrink-0" />
                  <input
                    type="text"
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    placeholder="Найти сообщение..."
                    className="flex-1 bg-transparent text-xs text-white placeholder:text-white/35 outline-none"
                  />
                  {chatSearch && (
                    <span className="text-[11px] font-mono text-white/45">
                      {visibleMessages.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowChatSearch(false);
                      setChatSearch("");
                    }}
                    className="text-white/45 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Pinned Message Banner */}
              {activeConv.pinnedMessage && (
                <div className="px-4 py-2 mc-liquid-surface border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => jumpToMessage(activeConv.pinnedMessage!.id)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <span className="w-0.5 h-7 rounded-full bg-[#C8FF00] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold text-[#C8FF00] flex items-center gap-1">
                        <Pin className="w-2.5 h-2.5" />
                        Закреплённое сообщение
                      </div>
                      <div className="text-xs text-white/75 truncate group-hover:text-white">
                        {stripFormattingTags(
                          activeConv.pinnedMessage.content ||
                            activeConv.pinnedMessage.attachmentName ||
                            "Вложение",
                          true
                        )}
                      </div>
                    </div>
                  </button>
                  {canPost && (
                    <button
                      type="button"
                      onClick={() => void setPinnedMessage(null)}
                      title="Открепить"
                      className="p-1.5 rounded-lg hover:bg-white/10 text-white/45 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Virtualized Messages / Channel Posts Stream */}
              <div
                ref={scrollContainerRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
                  setShowScrollDown(distance > 240);
                }}
                className="flex-1 overflow-y-auto mc-scroll px-3 sm:px-6 py-4 relative"
              >
                {loadingMsgs && messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-white/45">
                    Загрузка...
                  </div>
                ) : visibleMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto px-4">
                    {isSaved ? (
                      <div className="p-7 rounded-3xl mc-liquid-post flex flex-col items-center">
                        <Avatar name="Избранное" size="xl" isSaved />
                        <h3 className="mc-font-display text-base font-semibold text-white mt-4">
                          Ваше «Избранное»
                        </h3>
                        <p className="text-xs text-white/55 mt-2 leading-relaxed">
                          Сохраняйте сюда важные заметки, фото без сжатия, файлы,
                          голосовые, опросы или пересылайте посты из любых чатов.
                        </p>
                      </div>
                    ) : activeConv.peerUser?.isBot ? (
                      <div className="p-7 rounded-3xl mc-liquid-post flex flex-col items-center">
                        <Avatar name="MC PREMIUM" size="xl" isBot />
                        <h3 className="mc-font-display text-base font-semibold text-white mt-4">
                          MC PREMIUM
                        </h3>
                        <p className="text-xs text-white/60 mt-2 leading-relaxed">
                          Официальный бот для оплаты подписки{" "}
                          <strong className="text-[#C8FF00]">MC Premium (199 рублей)</strong>.
                          После оплаты обязательно напишите в этот чат{" "}
                          <strong className="text-white">«я оплатил(а)»</strong>.
                        </p>
                        <a
                          href="https://www.donationalerts.com/r/NoUser69"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-4 px-5 py-2.5 rounded-2xl mc-neon-lime-btn text-xs font-bold cursor-pointer"
                        >
                          Оплатить 199 рублей
                        </a>
                      </div>
                    ) : (
                      <p className="text-xs text-white/55 mc-liquid-dock px-4 py-2.5 rounded-full">
                        {chatSearch
                          ? "Ничего не найдено"
                          : isChannel
                            ? "Опубликуйте первый пост в канале"
                            : "Напишите первое сообщение"}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                  {hasMoreMsgs && !chatSearch.trim() && (
                    <div className="flex justify-center pb-3">
                      <button
                        type="button"
                        disabled={loadingOlderMsgs}
                        onClick={() => void loadOlderMessages()}
                        className="px-4 py-1.5 rounded-full mc-liquid-pill text-[11px] font-medium text-white/75 hover:text-[#C8FF00] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {loadingOlderMsgs ? "Загрузка..." : "Загрузить ранние сообщения"}
                      </button>
                    </div>
                  )}
                  <div
                    className="max-w-4xl mx-auto relative"
                    style={{ height: `${msgVirtualizer.getTotalSize()}px` }}
                  >
                    {msgVirtualizer.getVirtualItems().map((vRow) => {
                      const idx = vRow.index;
                      const msg = visibleMessages[idx];
                      if (!msg) return null;

                      const prev = idx > 0 ? visibleMessages[idx - 1] : null;
                      const dayLabel = formatDateDivider(msg.createdAt);
                      const prevDay = prev ? formatDateDivider(prev.createdAt) : null;
                      const showDate = dayLabel !== prevDay;

                      const isOutgoing = !isChannel && msg.senderId === user.id;
                      const isGrouped =
                        !isChannel &&
                        !showDate &&
                        prev &&
                        prev.kind !== "system" &&
                        prev.kind !== "call" &&
                        prev.senderId === msg.senderId &&
                        new Date(msg.createdAt).getTime() -
                          new Date(prev.createdAt).getTime() <
                          300_000;
                      const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
                        ([, uids]) => uids.length > 0
                      );
                      const attachmentSrc = withSessionUrl(msg.attachmentUrl);
                      const isPoll = msg.kind === "poll";
                      const isGiveaway = msg.kind === "giveaway";
                      const isPhoto = msg.kind === "image" && Boolean(attachmentSrc);
                      const hasCaption = Boolean(msg.content.trim());
                      const isColoredOut = isOutgoing && hasColorTags(msg.content);
                      const isDarkBubble = !isOutgoing || isPoll || isGiveaway || isColoredOut;
                      const isFlashed = flashedMsgId === msg.id;

                      return (
                        <div
                          key={msg.id}
                          data-index={idx}
                          ref={msgVirtualizer.measureElement}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            transform: `translateY(${vRow.start}px)`,
                          }}
                          className="pb-1"
                        >
                          {showDate && (
                            <div className="flex justify-center py-3">
                              <span className="px-3 py-1 rounded-full mc-liquid-dock text-[11px] text-white/70 font-medium">
                                {dayLabel}
                              </span>
                            </div>
                          )}

                          {msg.kind === "system" ? (
                            <div className="flex justify-center my-2">
                              <span className="px-3 py-1 rounded-full bg-white/[0.06] backdrop-blur-md text-[11px] text-white/60 text-center">
                                {stripFormattingTags(msg.content)}
                              </span>
                            </div>
                          ) : msg.kind === "call" ? (
                            <div className="flex justify-center my-2">
                              <div className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl mc-liquid-post text-xs text-white/85">
                                <span className="w-7 h-7 rounded-full bg-[#C8FF00]/15 text-[#C8FF00] flex items-center justify-center">
                                  {msg.content.toLowerCase().includes("видео") ? (
                                    <Video className="w-3.5 h-3.5" />
                                  ) : (
                                    <Phone className="w-3.5 h-3.5" />
                                  )}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <StyledName text={msg.sender?.displayName} />: {msg.content}
                                </span>
                                <span className="text-[10px] font-mono text-white/40">
                                  {formatTime(msg.createdAt)}
                                </span>
                                {!activeConv.isBlockedByMe && !activeConv.isBlockedByPeer && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void startCall(
                                        activeConv.id,
                                        msg.content.toLowerCase().includes("видео")
                                          ? "video"
                                          : "audio"
                                      )
                                    }
                                    className="text-[#C8FF00] hover:underline font-semibold cursor-pointer"
                                  >
                                    Перезвонить
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            <MessagePressable
                              messageId={msg.id}
                              onOpenMenu={openMessageContextMenu}
                              className={`flex items-end gap-2.5 group relative transition-all ${
                                isChannel
                                  ? "justify-center mt-3.5"
                                  : isOutgoing
                                    ? "justify-end"
                                    : "justify-start"
                              } ${!isChannel ? (isGrouped ? "mt-0.5" : "mt-2.5") : ""}`}
                            >
                              {!isOutgoing && activeConv.type === "group" && (
                                <div className="w-8 shrink-0">
                                  {!isGrouped && msg.sender && (
                                    <Avatar
                                      name={msg.sender.displayName}
                                      src={msg.sender.avatarUrl}
                                      color={msg.sender.avatarColor}
                                      size="sm"
                                      isBot={msg.sender.isBot}
                                    />
                                  )}
                                </div>
                              )}

                              <div
                                className={`flex flex-col relative ${
                                  isChannel
                                    ? "w-full max-w-[540px] items-start"
                                    : `max-w-[86%] sm:max-w-[72%] lg:max-w-[62%] ${
                                        isOutgoing ? "items-end" : "items-start"
                                      }`
                                } ${isFlashed ? "mc-msg-flash" : ""}`}
                              >
                                {/* Subtle hover/desktop menu button (in addition to double-tap & right-click) */}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    openMessageContextMenu(msg.id, {
                                      x: rect.left,
                                      y: rect.bottom,
                                    });
                                  }}
                                  aria-label="Меню сообщения"
                                  title="Действия (или двойной тап)"
                                  className={`hidden md:flex opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute -top-2.5 ${
                                    isOutgoing ? "-left-8" : "-right-8"
                                  } w-7 h-7 rounded-full mc-liquid-dock text-white/75 hover:text-[#C8FF00] items-center justify-center cursor-pointer z-10`}
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>

                                {/* Message Content Bubble */}
                                {msg.kind === "sticker" || msg.kind === "gif" ? (
                                  <StickerOrGifMessage
                                    msg={msg}
                                    isOutgoing={isOutgoing}
                                    isChannel={isChannel}
                                    isGroup={activeConv.type === "group"}
                                    onOpenGif={(url, name) =>
                                      handlePhotoSingleTap(url, name)
                                    }
                                    onComments={() => setCommentsPostId(msg.id)}
                                  />
                                ) : isPhoto && attachmentSrc ? (
                                  <div
                                    className={`mc-message-bubble rounded-2xl overflow-hidden shadow-[0_12px_34px_rgba(0,0,0,0.48)] ${
                                      isChannel
                                        ? "mc-liquid-post w-full max-w-full"
                                        : hasCaption
                                          ? isColoredOut
                                            ? "mc-liquid-bubble-out-dark text-white"
                                            : isOutgoing
                                              ? "mc-liquid-bubble-out text-[#0A0C0F]"
                                              : "mc-liquid-bubble-in text-[#F2F4F7]"
                                          : ""
                                    }`}
                                  >
                                    {(msg.forwardedFromName ||
                                      (!isOutgoing &&
                                        !isGrouped &&
                                        activeConv.type === "group" &&
                                        msg.sender)) && (
                                      <div
                                        className={`px-3 py-1.5 text-[11px] flex items-center gap-1.5 ${
                                          isOutgoing && hasCaption
                                            ? "text-[#0A0C0F]/80"
                                            : "bg-[#131822]/90 text-white/80"
                                        }`}
                                      >
                                        {msg.forwardedFromName ? (
                                          <>
                                            <Forward className="w-3 h-3 opacity-75 shrink-0" />
                                            <span className="truncate font-medium">
                                              Переслано от{" "}
                                              <StyledName text={msg.forwardedFromName} />
                                            </span>
                                          </>
                                        ) : (
                                          <span
                                            style={{ color: msg.sender?.avatarColor }}
                                            className="font-semibold truncate flex items-center gap-1"
                                          >
                                            <StyledName
                                              text={msg.sender?.displayName}
                                              font={msg.sender?.nameFont}
                                              color={msg.sender?.nameColor}
                                              isPremium={msg.sender?.isPremium}
                                            />
                                            {msg.sender?.statusEmoji ? (
                                              <span>{msg.sender.statusEmoji}</span>
                                            ) : null}
                                          </span>
                                        )}
                                      </div>
                                    )}

                                    <div className="relative leading-none bg-black/25">
                                      <button
                                        type="button"
                                        data-message-photo
                                        onClick={() =>
                                          handlePhotoSingleTap(
                                            attachmentSrc,
                                            msg.attachmentName ?? "photo.jpg",
                                            msg.content || undefined
                                          )
                                        }
                                        className="block w-full cursor-zoom-in p-0 border-0 bg-transparent leading-none"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={attachmentSrc}
                                          alt={msg.attachmentName ?? "Фото"}
                                          loading="lazy"
                                          decoding="async"
                                          className={`block ${
                                            isChannel
                                              ? "w-full max-h-[460px] object-cover"
                                              : "w-auto h-auto max-w-[min(390px,80vw)] max-h-[460px] object-contain"
                                          }`}
                                        />
                                      </button>
                                      {!hasCaption && (
                                        <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/62 backdrop-blur-md text-white text-[10px] font-mono tabular-nums inline-flex items-center gap-1.5 select-none shadow">
                                          {isChannel && (
                                            <span className="inline-flex items-center gap-1 text-white/90">
                                              <Eye className="w-3 h-3" />
                                              {formatViews(msg.viewsCount)}
                                            </span>
                                          )}
                                          <span>{formatTime(msg.createdAt)}</span>
                                          {isOutgoing && (
                                            <CheckCheck className="w-3 h-3 text-[#C8FF00]" />
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {hasCaption && (
                                      <div className="px-3.5 py-2.5 text-[14px] leading-relaxed break-words">
                                        <div className="whitespace-pre-wrap">
                                          <RichText
                                            text={msg.content}
                                            isOutgoing={!isDarkBubble}
                                            onOpenInviteSlug={(slug) =>
                                              setPendingInviteSlug(slug)
                                            }
                                          />
                                        </div>
                                        <div
                                          className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono tabular-nums select-none ${
                                            !isDarkBubble
                                              ? "text-[#0A0C0F]/65"
                                              : "text-white/45"
                                          }`}
                                        >
                                          {isChannel && (
                                            <span className="inline-flex items-center gap-1 mr-1">
                                              <Eye className="w-3 h-3" />
                                              {formatViews(msg.viewsCount)}
                                            </span>
                                          )}
                                          {msg.isEdited && <span>изм.</span>}
                                          <span>{formatTime(msg.createdAt)}</span>
                                          {isOutgoing && (
                                            <CheckCheck className="w-3.5 h-3.5 text-[#0A0C0F]/80" />
                                          )}
                                        </div>
                                      </div>
                                    )}

                                    {isChannel && (
                                      <ChannelCommentsButton
                                        count={msg.commentsCount}
                                        onClick={() => setCommentsPostId(msg.id)}
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <div
                                    className={`mc-message-bubble relative rounded-2xl overflow-hidden text-[14px] leading-relaxed break-words ${
                                      isChannel
                                        ? "w-full mc-liquid-post text-[#F2F4F7]"
                                        : isPoll || isGiveaway
                                          ? "mc-liquid-post text-white"
                                          : isColoredOut
                                            ? `mc-liquid-bubble-out-dark text-white ${
                                                isGrouped
                                                  ? "rounded-tr-md"
                                                  : "rounded-br-md"
                                              }`
                                            : isOutgoing
                                              ? `mc-liquid-bubble-out text-[#0A0C0F] ${
                                                  isGrouped
                                                    ? "rounded-tr-md"
                                                    : "rounded-br-md"
                                                }`
                                              : `mc-liquid-bubble-in text-[#F2F4F7] ${
                                                  isGrouped
                                                    ? "rounded-tl-md"
                                                    : "rounded-bl-md"
                                                }`
                                    }`}
                                  >
                                    <div className="px-3.5 py-2.5">
                                      {isChannel && !isGiveaway && (
                                        <div className="flex items-center gap-2 mb-1.5">
                                          <StyledName
                                            text={activeConv.title}
                                            className="text-xs font-semibold text-[#C8FF00]"
                                          />
                                        </div>
                                      )}

                                      {!isChannel &&
                                        !isOutgoing &&
                                        !isGrouped &&
                                        activeConv.type === "group" &&
                                        msg.sender && (
                                          <div
                                            style={
                                              !msg.sender.nameColor
                                                ? { color: msg.sender.avatarColor }
                                                : undefined
                                            }
                                            className="text-xs font-semibold mb-0.5 truncate flex items-center gap-1"
                                          >
                                            <StyledName
                                              text={msg.sender.displayName}
                                              font={msg.sender.nameFont}
                                              color={msg.sender.nameColor}
                                              isPremium={msg.sender.isPremium}
                                              isBot={msg.sender.isBot}
                                            />
                                            {msg.sender.statusEmoji ? (
                                              <span>{msg.sender.statusEmoji}</span>
                                            ) : null}
                                          </div>
                                        )}

                                      {msg.forwardedFromName && (
                                        <div
                                          className={`flex items-center gap-1.5 text-[11px] font-medium mb-1.5 ${
                                            !isDarkBubble
                                              ? "text-[#0A0C0F]/70"
                                              : "text-[#C8FF00]"
                                          }`}
                                        >
                                          <Forward className="w-3 h-3 shrink-0" />
                                          <span className="truncate">
                                            Переслано от{" "}
                                            <StyledName text={msg.forwardedFromName} />
                                          </span>
                                        </div>
                                      )}

                                      {msg.replyTo && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            jumpToMessage(msg.replyTo!.id);
                                          }}
                                          className={`w-full text-left mb-2 pl-2.5 py-1 pr-2 rounded-lg border-l-2 text-xs cursor-pointer transition-opacity hover:opacity-100 ${
                                            !isDarkBubble
                                              ? "bg-[#0A0C0F]/10 border-[#0A0C0F]/60 text-[#0A0C0F]/85"
                                              : "bg-white/[0.06] border-[#C8FF00] text-white/80"
                                          }`}
                                        >
                                          <div className="font-semibold text-[11px] truncate">
                                            <StyledName text={msg.replyTo.senderName} />
                                          </div>
                                          <div className="truncate opacity-80">
                                            {stripFormattingTags(
                                              msg.replyTo.content,
                                              true
                                            )}
                                          </div>
                                        </button>
                                      )}

                                      {isGiveaway && msg.giveaway && (
                                        <GiveawayCard
                                          giveaway={msg.giveaway}
                                          canManage={isAdmin}
                                          onParticipate={() => participateGiveaway(msg.id)}
                                          onFinalizeNow={() => finalizeGiveawayNow(msg.id)}
                                          onOpenImage={(url, name) =>
                                            handlePhotoSingleTap(url, name)
                                          }
                                          onOpenInviteSlug={(slug) =>
                                            setPendingInviteSlug(slug)
                                          }
                                        />
                                      )}

                                      {isPoll && msg.poll && (
                                        <PollCard
                                          poll={msg.poll}
                                          canClose={msg.senderId === user.id || isAdmin}
                                          onVote={(payload) => votePoll(msg.id, payload)}
                                        />
                                      )}

                                      {msg.kind === "file" && attachmentSrc && (
                                        <a
                                          href={attachmentSrc}
                                          download={msg.attachmentName ?? "file"}
                                          onClick={(e) => e.stopPropagation()}
                                          className={`flex items-center gap-3 p-2.5 rounded-xl mb-1 transition-colors ${
                                            isOutgoing
                                              ? "bg-[#0A0C0F]/10 hover:bg-[#0A0C0F]/16 text-[#0A0C0F]"
                                              : "bg-white/[0.06] hover:bg-white/[0.11] text-white"
                                          }`}
                                        >
                                          <div
                                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                              isOutgoing
                                                ? "bg-[#0A0C0F] text-[#C8FF00]"
                                                : "bg-[#C8FF00]/15 text-[#C8FF00]"
                                            }`}
                                          >
                                            <FileText className="w-5 h-5" />
                                          </div>
                                          <div className="flex-1 min-w-0">
                                            <div className="text-xs font-semibold truncate max-w-[200px] sm:max-w-[260px]">
                                              {msg.attachmentName ?? "Файл"}
                                            </div>
                                            <div className="text-[11px] opacity-65 font-mono">
                                              {formatBytes(msg.attachmentSize)}
                                            </div>
                                          </div>
                                          <Download className="w-4 h-4 opacity-75 shrink-0" />
                                        </a>
                                      )}

                                      {msg.kind === "voice" && (
                                        <VoicePlayer
                                          src={msg.attachmentUrl}
                                          durationSec={msg.voiceDurationSec ?? 8}
                                          waveform={msg.voiceWaveform}
                                          isOutgoing={isOutgoing}
                                          transcript={msg.voiceTranscript}
                                          isPremium={user.isPremium}
                                          onTranscribe={() =>
                                            transcribeVoiceMessage(msg.id)
                                          }
                                          onRequirePremium={() => {
                                            showToast(
                                              "Перевод голосовых в текст доступен с MC Premium"
                                            );
                                            setProfileTab("premium");
                                          }}
                                          onCopyTranscript={(t) =>
                                            void copyWithToast(t, "Текст скопирован")
                                          }
                                        />
                                      )}

                                      {msg.kind !== "voice" &&
                                        msg.kind !== "poll" &&
                                        msg.kind !== "giveaway" &&
                                        msg.content && (
                                          <div className="whitespace-pre-wrap">
                                            <RichText
                                              text={msg.content}
                                              isOutgoing={!isDarkBubble}
                                              onOpenInviteSlug={(slug) =>
                                                setPendingInviteSlug(slug)
                                              }
                                            />
                                          </div>
                                        )}

                                      <div
                                        className={`flex items-center justify-end gap-1.5 mt-1.5 text-[10px] font-mono tabular-nums select-none ${
                                          !isDarkBubble
                                            ? "text-[#0A0C0F]/65"
                                            : "text-white/45"
                                        }`}
                                      >
                                        {isChannel && (
                                          <span
                                            className="inline-flex items-center gap-1 text-white/55 mr-1"
                                            title={`Просмотров: ${msg.viewsCount}`}
                                          >
                                            <Eye className="w-3 h-3" />
                                            {formatViews(msg.viewsCount)}
                                          </span>
                                        )}
                                        {msg.isEdited && <span>изм.</span>}
                                        <span>{formatTime(msg.createdAt)}</span>
                                        {isOutgoing && (
                                          <CheckCheck
                                            className={`w-3.5 h-3.5 ${
                                              isDarkBubble
                                                ? "text-[#C8FF00]"
                                                : "text-[#0A0C0F]/80"
                                            }`}
                                          />
                                        )}
                                      </div>
                                    </div>

                                    {isChannel && (
                                      <ChannelCommentsButton
                                        count={msg.commentsCount}
                                        onClick={() => setCommentsPostId(msg.id)}
                                      />
                                    )}
                                  </div>
                                )}

                                {/* Animated Reactions Row */}
                                {reactionEntries.length > 0 && (
                                  <div
                                    className={`flex flex-wrap gap-1.5 mt-1.5 ${
                                      isOutgoing ? "justify-end" : "justify-start"
                                    }`}
                                  >
                                    {reactionEntries.map(([emoji, userIds]) => {
                                      const mine = userIds.includes(user.id);
                                      return (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void toggleReaction(msg.id, emoji);
                                          }}
                                          aria-label={`${
                                            mine ? "Убрать" : "Поставить"
                                          } реакцию ${emoji}, ${userIds.length}`}
                                          aria-pressed={mine}
                                          className={`mc-reaction-pop inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border backdrop-blur-xl transition-all cursor-pointer ${
                                            mine
                                              ? "bg-[#C8FF00]/22 border-[#C8FF00]/60 text-[#C8FF00] shadow-[0_0_14px_rgba(200,255,0,0.2)]"
                                              : "bg-[#141A24]/90 border-white/12 text-white/85 hover:border-white/25"
                                          }`}
                                        >
                                          <AnimatedEmoji emoji={emoji} className="text-sm" />
                                          <span className="font-mono text-[10px] tabular-nums font-semibold">
                                            {userIds.length}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </MessagePressable>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  </>
                )}

                {showScrollDown && (
                  <button
                    type="button"
                    onClick={() => scrollMessagesToBottom(true)}
                    title="Вниз"
                    className="sticky bottom-3 float-right w-10 h-10 rounded-full mc-liquid-dock text-white hover:border-[#C8FF00]/60 hover:text-[#C8FF00] flex items-center justify-center shadow-xl cursor-pointer z-10"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Composer Area */}
              <div className="px-3 sm:px-6 pt-1.5 mc-safe-bottom shrink-0 relative z-10">
                {activeConv.isBlockedByMe && activeConv.peerUser ? (
                  <div className="max-w-xl mx-auto py-3 px-4 rounded-2xl mc-liquid-dock flex items-center justify-between gap-3">
                    <span className="text-xs text-[#FF9AA4]">
                      Вы заблокировали этого пользователя
                    </span>
                    <button
                      type="button"
                      onClick={() => void toggleBlockPeer(activeConv.peerUser!, true)}
                      className="px-3.5 py-1.5 rounded-xl mc-neon-lime-btn text-xs font-bold cursor-pointer shrink-0"
                    >
                      Разблокировать
                    </button>
                  </div>
                ) : activeConv.isBlockedByPeer ? (
                  <div className="max-w-xl mx-auto py-3 px-4 rounded-2xl mc-liquid-dock text-center text-xs text-white/55">
                    Вы не можете отправлять сообщения этому пользователю
                  </div>
                ) : canPost ? (
                  <div className="max-w-4xl mx-auto">
                    {isChannel && isAdmin && scheduledCount > 0 && (
                      <div className="mb-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            closeAllOverlays();
                            setScheduledModalTab("list");
                          }}
                          className="px-3 py-1 rounded-full mc-liquid-pill border-[#38BDF8]/35 text-[11px] font-semibold text-[#38BDF8] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Отложенные посты ({scheduledCount})</span>
                        </button>
                      </div>
                    )}

                    {showEmojiPopover && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mb-2 p-2.5 rounded-3xl mc-liquid-menu w-full max-w-[360px] ml-auto mc-animate-in space-y-2"
                      >
                        <div className="grid grid-cols-2 p-0.5 rounded-xl bg-black/45 border border-white/[0.08] gap-0.5">
                          <button
                            type="button"
                            onClick={() => setEmojiPopoverTab("standard")}
                            className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                              emojiPopoverTab === "standard"
                                ? "bg-white/15 text-white"
                                : "text-white/50 hover:text-white"
                            }`}
                          >
                            Эмодзи
                          </button>
                          <button
                            type="button"
                            onClick={() => setEmojiPopoverTab("premium")}
                            className={`py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                              emojiPopoverTab === "premium"
                                ? "bg-[#C8FF00] text-[#0A0C0F]"
                                : "text-[#C8FF00]/85 hover:text-[#C8FF00]"
                            }`}
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Премиум ({PREMIUM_EMOJIS_COUNT})</span>
                            {!user.isPremium && <Lock className="w-2.5 h-2.5" />}
                          </button>
                        </div>

                        {emojiPopoverTab === "standard" ? (
                          <div className="grid grid-cols-8 gap-1">
                            {QUICK_COMPOSER_EMOJIS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => composerRef.current?.insertText(em)}
                                className="h-8 rounded-lg hover:bg-white/10 text-lg flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        ) : !user.isPremium ? (
                          <div className="py-4 px-2 text-center space-y-2.5">
                            <p className="text-[11px] text-white/75 leading-relaxed">
                              Коллекция из{" "}
                              <strong className="text-[#C8FF00]">
                                {PREMIUM_EMOJIS_COUNT} анимированных премиум-эмодзи
                              </strong>{" "}
                              для текста, постов и историй доступна только с{" "}
                              <strong className="text-white">MC Premium</strong>.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                closeAllOverlays();
                                setProfileTab("premium");
                              }}
                              className="px-4 py-1.5 rounded-xl mc-neon-lime-btn text-[11px] font-bold cursor-pointer"
                            >
                              Подключить Premium
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-white/35 absolute left-2.5 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={peSearch}
                                onChange={(e) => setPeSearch(e.target.value)}
                                placeholder={`Поиск среди ${PREMIUM_EMOJIS_COUNT} эмодзи...`}
                                className="w-full pl-8 pr-6 py-1.5 rounded-xl bg-black/40 border border-white/[0.09] focus:border-[#C8FF00]/60 text-[11px] text-white placeholder:text-white/35 outline-none"
                              />
                              {peSearch && (
                                <button
                                  type="button"
                                  onClick={() => setPeSearch("")}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            {!peSearch.trim() && (
                              <div className="flex items-center gap-1 overflow-x-auto mc-format-scroll pb-0.5">
                                {PREMIUM_EMOJI_CATEGORIES.map((c) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => setPeCategory(c.id)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                      peCategory === c.id
                                        ? "bg-[#C8FF00]/22 text-[#C8FF00] border border-[#C8FF00]/45"
                                        : "text-white/55 hover:text-white hover:bg-white/[0.06]"
                                    }`}
                                  >
                                    {c.icon} {c.label}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => setPeCategory("all")}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                    peCategory === "all"
                                      ? "bg-[#C8FF00]/22 text-[#C8FF00] border border-[#C8FF00]/45"
                                      : "text-white/55 hover:text-white hover:bg-white/[0.06]"
                                  }`}
                                >
                                  Все ({PREMIUM_EMOJIS_COUNT})
                                </button>
                              </div>
                            )}

                            <div className="grid grid-cols-6 gap-1.5 max-h-52 overflow-y-auto mc-scroll pr-0.5">
                              {filteredPremiumEmojis.length === 0 ? (
                                <div className="col-span-6 py-5 text-center text-[11px] text-white/45">
                                  Ничего не найдено
                                </div>
                              ) : (
                                filteredPremiumEmojis.map((pe) => (
                                  <button
                                    key={pe.id}
                                    type="button"
                                    title={pe.label}
                                    onClick={() =>
                                      composerRef.current?.insertPremiumEmoji(pe.id)
                                    }
                                    className="h-11 rounded-xl bg-white/[0.04] hover:bg-white/[0.12] border border-transparent hover:border-[#C8FF00]/45 flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={pe.src}
                                      alt={pe.fallback}
                                      loading="lazy"
                                      decoding="async"
                                      className="w-8 h-8 object-contain"
                                    />
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rounded-3xl mc-liquid-dock overflow-hidden">
                      {(replyTo || editingMsg) && (
                        <div className="px-3.5 py-2 bg-[#C8FF00]/[0.08] border-b border-white/[0.08] flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 border-l-2 border-[#C8FF00] pl-2.5">
                            <div className="text-[11px] font-semibold text-[#C8FF00]">
                              {editingMsg
                                ? "Редактирование сообщения"
                                : `Ответ ${stripFormattingTags(
                                    replyTo?.sender?.displayName ?? ""
                                  )}`}
                            </div>
                            <div className="text-xs text-white/70 truncate">
                              {stripFormattingTags(
                                (editingMsg ?? replyTo)?.content ||
                                  (editingMsg ?? replyTo)?.poll?.question ||
                                  (editingMsg ?? replyTo)?.giveaway?.conditions ||
                                  (editingMsg ?? replyTo)?.attachmentName ||
                                  "Вложение",
                                true
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingMsg) {
                                setEditingMsg(null);
                                setDraft("");
                              } else {
                                setReplyTo(null);
                              }
                            }}
                            className="p-1 rounded-lg hover:bg-white/10 text-white/50 hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {recording ? (
                        <div className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#FF4D5E] animate-pulse" />
                            <span className="text-xs font-medium text-white">Запись...</span>
                            <span className="text-xs font-mono text-[#C8FF00] tabular-nums">
                              {formatDuration(recordSeconds)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={cancelVoiceRecording}
                              className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white/80 cursor-pointer"
                            >
                              Отмена
                            </button>
                            <button
                              type="button"
                              onClick={() => void stopAndSendVoice()}
                              className="px-3.5 py-1.5 rounded-xl mc-neon-lime-btn text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Отправить
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <FormatToolbar
                            isPremium={user.isPremium}
                            activeColor={activeTextColor}
                            onApplyColor={handleApplyTextColor}
                            onRequirePremium={() => {
                              showToast("Цветной текст доступен только с MC Premium");
                              setProfileTab("premium");
                            }}
                            onBeforeAction={() => composerRef.current?.saveSelection()}
                            onFormat={(action) => composerRef.current?.applyFormat(action)}
                          />
                          <div className="px-2.5 py-2 flex items-end gap-1.5">
                            <button
                              type="button"
                              disabled={uploadingFile}
                              onClick={(e) => {
                                e.stopPropagation();
                                const next = !showAttachMenu;
                                closeAllOverlays();
                                setShowAttachMenu(next);
                              }}
                              title="Прикрепить медиа"
                              aria-label="Прикрепить медиа"
                              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                                showAttachMenu
                                  ? "bg-[#C8FF00]/20 text-[#C8FF00]"
                                  : "hover:bg-white/[0.08] text-white/60 hover:text-[#C8FF00]"
                              }`}
                            >
                              <Paperclip className="w-[18px] h-[18px]" />
                            </button>
                            <input
                              ref={fileInputRef}
                              type="file"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                handlePickFile(f);
                              }}
                            />

                            <RichComposer
                              ref={composerRef}
                              value={draft}
                              activeColor={user.isPremium ? activeTextColor : null}
                              onChange={(val) => {
                                setDraft(val);
                                const now = Date.now();
                                if (
                                  activeConvId &&
                                  val.trim() &&
                                  now - lastTypingSentRef.current >= 2800
                                ) {
                                  lastTypingSentRef.current = now;
                                  void apiFetch(
                                    `/api/conversations/${activeConvId}/typing`,
                                    { method: "POST" }
                                  ).catch(() => {});
                                }
                              }}
                              onSend={(val) => void sendOrEditMessage(val)}
                              onPasteFile={handlePickFile}
                              placeholder={
                                isSaved
                                  ? "Записать заметку..."
                                  : isChannel
                                    ? "Опубликовать пост..."
                                    : "Сообщение..."
                              }
                            />

                            {isChannel && isAdmin && !editingMsg && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  closeAllOverlays();
                                  setScheduledModalTab("create");
                                }}
                                title="Поставить пост на таймер"
                                aria-label="Поставить пост на таймер"
                                className="w-9 h-9 rounded-xl hover:bg-[#38BDF8]/15 text-white/60 hover:text-[#38BDF8] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                              >
                                <Clock className="w-[18px] h-[18px]" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                composerRef.current?.saveSelection();
                                const next = !showEmojiPopover;
                                closeAllOverlays();
                                setShowEmojiPopover(next);
                              }}
                              title="Эмодзи и Премиум-эмодзи"
                              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                                showEmojiPopover
                                  ? "bg-[#C8FF00]/18 text-[#C8FF00]"
                                  : "hover:bg-white/[0.08] text-white/60 hover:text-white"
                              }`}
                            >
                              <Smile className="w-[18px] h-[18px]" />
                            </button>

                            {draft.trim() ||
                            (editingMsg &&
                              editingMsg.kind !== "text" &&
                              editingMsg.kind !== "giveaway") ? (
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() => void sendOrEditMessage()}
                                title={editingMsg ? "Сохранить" : "Отправить"}
                                className="w-9 h-9 rounded-xl mc-neon-lime-btn active:scale-95 disabled:opacity-50 flex items-center justify-center transition-all shrink-0 cursor-pointer"
                              >
                                {editingMsg ? (
                                  <Check className="w-4 h-4 stroke-[2.5]" />
                                ) : (
                                  <Send className="w-4 h-4" />
                                )}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={uploadingFile}
                                onClick={() => void startVoiceRecording()}
                                title="Записать голосовое"
                                className="w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-[#C8FF00] hover:text-[#0A0C0F] text-white/80 flex items-center justify-center transition-all shrink-0 cursor-pointer"
                              >
                                <Mic className="w-[18px] h-[18px]" />
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="max-w-[540px] mx-auto">
                    <button
                      type="button"
                      onClick={() => void toggleMuteChat(activeConv)}
                      className={`w-full py-3.5 px-5 rounded-3xl mc-liquid-dock flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer active:scale-[0.99] ${
                        activeConv.isMuted
                          ? "text-[#C8FF00] border-[#C8FF00]/40 hover:bg-[#C8FF00]/10"
                          : "text-white/90 hover:text-[#C8FF00] hover:bg-white/[0.08]"
                      }`}
                    >
                      {activeConv.isMuted ? (
                        <>
                          <Bell className="w-4 h-4 text-[#C8FF00]" />
                          <span>Включить уведомления</span>
                        </>
                      ) : (
                        <>
                          <BellOff className="w-4 h-4 text-white/75" />
                          <span>Выключить уведомления</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-3xl mc-liquid-modal p-8 flex flex-col items-center mc-animate-in">
                <McLogo size={54} />
                <h2 className="mc-font-display text-lg font-semibold text-white mt-4">
                  MC: MadCompany
                </h2>
                <p className="text-xs text-white/55 mt-2 leading-relaxed">
                  Выберите чат слева, откройте «Избранное» или создайте новый канал,
                  группу или диалог.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openNewChat("direct")}
                    className="px-4 py-2.5 rounded-xl mc-neon-lime-btn text-xs font-bold cursor-pointer"
                  >
                    Новый чат
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewChat("group")}
                    className="px-3.5 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-white cursor-pointer"
                  >
                    Группа
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewChat("channel")}
                    className="px-3.5 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-white cursor-pointer"
                  >
                    Канал
                  </button>
                  <button
                    type="button"
                    onClick={() => void openBotConversation()}
                    className="px-3.5 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-[#C8FF00] cursor-pointer"
                  >
                    MC PREMIUM
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      )}

      {/* Right Info Drawer */}
      {activeConv && showInfoDrawer && currentNav !== "bot" && (
        <>
        <div
          className="fixed inset-0 z-20 bg-black/50 backdrop-blur-[2px] xl:hidden"
          onClick={() => setShowInfoDrawer(false)}
        />
        <aside className="fixed inset-y-0 right-0 z-30 w-full sm:w-[330px] xl:static mc-liquid-sidebar border-l border-white/[0.1] flex flex-col shrink-0 mc-slide-right">
          <div className="h-[64px] px-4 border-b border-white/[0.08] flex items-center justify-between shrink-0">
            <span className="text-sm font-semibold text-white">Информация</span>
            <button
              type="button"
              onClick={() => setShowInfoDrawer(false)}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto mc-scroll p-4 space-y-5">
            <div className="flex flex-col items-center text-center">
              <div className="relative">
                <Avatar
                  name={activeConv.title}
                  src={activeConv.avatarUrl}
                  color={activeConv.avatarColor}
                  size="xl"
                  isGroup={activeConv.type === "group"}
                  isChannel={activeConv.type === "channel"}
                  isSaved={activeConv.type === "saved"}
                  isBot={activeConv.peerUser?.isBot}
                  status={
                    activeConv.type === "direct" && !activeConv.isBlockedByMe
                      ? activeConv.peerUser?.status
                      : null
                  }
                />
                {(activeConv.type === "group" ||
                  (activeConv.type === "channel" && isAdmin)) && (
                  <>
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => coverInputRef.current?.click()}
                      title="Сменить обложку из галереи"
                      className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#C8FF00] text-[#0A0C0F] flex items-center justify-center shadow-lg cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleCoverUpload}
                    />
                  </>
                )}
              </div>

              <h3 className="mc-font-display text-base font-semibold text-white mt-3">
                <StyledName
                  text={activeConv.title}
                  font={activeConv.peerUser?.nameFont}
                  color={activeConv.peerUser?.nameColor}
                  isPremium={activeConv.peerUser?.isPremium}
                  isBot={activeConv.peerUser?.isBot}
                />
              </h3>
              <p className="text-xs text-white/45 mt-0.5 font-mono">
                {isSaved
                  ? "Личное облако"
                  : isChannel
                    ? pluralSubscribers(activeConv.memberCount)
                    : activeConv.type === "group"
                      ? pluralMembers(activeConv.memberCount)
                      : activeConv.peerUser
                        ? `@${activeConv.peerUser.username}`
                        : ""}
              </p>
              {(isSaved || activeConv.description || activeConv.peerUser?.bio) && (
                <p className="text-xs text-white/60 mt-2.5 leading-relaxed">
                  {isSaved
                    ? "Персональное хранилище заметок, фото, файлов и пересланных сообщений."
                    : stripFormattingTags(
                        activeConv.type === "direct"
                          ? activeConv.peerUser?.bio
                          : activeConv.description
                      )}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 w-full mt-4">
                <button
                  type="button"
                  onClick={() => void toggleMuteChat(activeConv)}
                  className="py-2 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-white/80 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {activeConv.isMuted ? (
                    <>
                      <BellOff className="w-3.5 h-3.5 text-[#FF8591]" />
                      Тихо
                    </>
                  ) : (
                    <>
                      <Bell className="w-3.5 h-3.5 text-[#C8FF00]" />
                      Звук
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void togglePinChat(activeConv)}
                  className="py-2 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-white/80 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Pin className="w-3.5 h-3.5 text-[#C8FF00]" />
                  {activeConv.isPinned ? "Откр." : "Закр."}
                </button>
              </div>

              {/* Block / Unblock in Direct Messages */}
              {activeConv.type === "direct" &&
                activeConv.peerUser &&
                !activeConv.peerUser.isBot && (
                  <button
                    type="button"
                    onClick={() =>
                      void toggleBlockPeer(
                        activeConv.peerUser!,
                        activeConv.isBlockedByMe
                      )
                    }
                    className={`mt-2.5 w-full py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      activeConv.isBlockedByMe
                        ? "bg-[#22E58B]/14 hover:bg-[#22E58B]/22 border-[#22E58B]/40 text-[#22E58B]"
                        : "bg-[#FF4D5E]/12 hover:bg-[#FF4D5E]/20 border-[#FF4D5E]/35 text-[#FF8591]"
                    }`}
                  >
                    {activeConv.isBlockedByMe ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Разблокировать пользователя
                      </>
                    ) : (
                      <>
                        <Ban className="w-3.5 h-3.5" />
                        Заблокировать пользователя
                      </>
                    )}
                  </button>
                )}
            </div>

            {/* Invite Link Box */}
            {activeConv.inviteSlug &&
              (activeConv.type === "group" || activeConv.type === "channel") && (
                <div className="p-3.5 rounded-2xl bg-black/35 border border-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-white/60">
                      Ссылка-приглашение
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void regenerateInvite(activeConv)}
                        title="Перевыпустить ссылку"
                        className="text-[10px] text-white/45 hover:text-[#C8FF00] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Сбросить
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyWithToast(
                        buildInviteUrl(activeConv.inviteSlug!),
                        "Ссылка-приглашение скопирована!"
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-left text-[11px] font-mono text-[#C8FF00] truncate flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate">/?join={activeConv.inviteSlug}</span>
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              )}

            {/* Dedicated «Администраторы» Settings Row for Channels & Groups */}
            {(activeConv.type === "channel" || activeConv.type === "group") &&
              isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    closeAllOverlays();
                    setShowChannelAdmins(true);
                  }}
                  className="w-full p-3.5 rounded-2xl bg-[#C8FF00]/[0.07] hover:bg-[#C8FF00]/[0.13] border border-[#C8FF00]/30 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-[#C8FF00]/20 text-[#C8FF00] flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-white">
                        Администраторы
                      </span>
                      <span className="block text-[10px] text-white/50 truncate">
                        {isOwner
                          ? "Добавить или снять права на посты"
                          : "Список администраторов канала"}
                      </span>
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 shrink-0 text-xs font-mono font-bold text-[#C8FF00]">
                    {
                      activeConv.members.filter(
                        (m) => m.role === "owner" || m.role === "admin"
                      ).length
                    }
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </button>
              )}

            {/* Members / Admins Management */}
            {(activeConv.type === "group" || activeConv.type === "channel") && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-white/75">
                    {isChannel ? "Подписчики" : "Участники"} ({activeConv.memberCount})
                  </span>
                  {(activeConv.type === "group" || isAdmin) &&
                    addableContacts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAddMember((v) => !v)}
                        className="text-[11px] text-[#C8FF00] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3" />
                        Добавить
                      </button>
                    )}
                </div>

                {showAddMember && addableContacts.length > 0 && (
                  <div className="mb-2.5 p-2 rounded-xl bg-black/40 border border-[#C8FF00]/30 space-y-1 max-h-36 overflow-y-auto mc-scroll">
                    {addableContacts.map((u) => {
                      const linkOnly = u.invitePrivacy !== "everyone";
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => void addMemberToActive(u.id)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.06] text-left cursor-pointer ${
                            linkOnly ? "opacity-60" : ""
                          }`}
                        >
                          <Avatar
                            name={u.displayName}
                            src={u.avatarUrl}
                            color={u.avatarColor}
                            size="xs"
                          />
                          <StyledName
                            text={u.displayName}
                            font={u.nameFont}
                            className="text-xs text-white flex-1"
                          />
                          {linkOnly ? (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-white/65 shrink-0">
                              по ссылке
                            </span>
                          ) : (
                            <Plus className="w-3.5 h-3.5 text-[#C8FF00]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-1 max-h-56 overflow-y-auto mc-scroll">
                  {activeConv.members.map((m) => (
                    <div
                      key={m.userId}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-white/[0.04]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={m.displayName}
                          src={m.avatarUrl}
                          color={m.avatarColor}
                          size="sm"
                          status={m.status}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate flex items-center gap-1">
                            <StyledName
                              text={m.displayName}
                              font={m.nameFont}
                              color={m.nameColor}
                              isPremium={m.isPremium}
                            />
                            {m.userId === user.id ? (
                              <span className="text-white/40">(вы)</span>
                            ) : null}
                          </div>
                          <div className="text-[10px] font-mono text-white/40 truncate">
                            @{m.username}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {m.role !== "member" && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#C8FF00]/14 text-[#C8FF00] font-medium">
                            {m.role === "owner" ? "создатель" : "админ"}
                          </span>
                        )}
                        {isOwner && m.userId !== user.id && m.role !== "owner" && (
                          <button
                            type="button"
                            onClick={() => void toggleMemberAdmin(m.userId, m.role)}
                            title={
                              m.role === "admin"
                                ? "Снять права администратора"
                                : "Назначить администратором (полные права на посты)"
                            }
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              m.role === "admin"
                                ? "bg-[#FF4D5E]/15 text-[#FF8591] hover:bg-[#FF4D5E]/25"
                                : "bg-white/[0.06] text-white/60 hover:text-[#C8FF00] hover:bg-[#C8FF00]/15"
                            }`}
                          >
                            {m.role === "admin" ? (
                              <ShieldOff className="w-3.5 h-3.5" />
                            ) : (
                              <Shield className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Shared Media */}
            <div>
              <div className="text-xs font-semibold text-white/75 mb-2">
                Медиа ({sharedMedia.length})
              </div>
              {sharedMedia.length === 0 ? (
                <p className="text-[11px] text-white/35">Фотографий пока нет</p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {sharedMedia.slice(0, 12).map((m) => {
                    const url = withSessionUrl(m.attachmentUrl) ?? "";
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url,
                            name: m.attachmentName ?? "photo.jpg",
                            caption: m.content || undefined,
                          })
                        }
                        className="aspect-square rounded-xl overflow-hidden bg-[#171C25] border border-white/[0.06] cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={m.attachmentName ?? "Медиа"}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover hover:scale-105 transition-transform"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Shared Files */}
            <div>
              <div className="text-xs font-semibold text-white/75 mb-2">
                Файлы ({sharedFiles.length})
              </div>
              {sharedFiles.length === 0 ? (
                <p className="text-[11px] text-white/35">Файлов пока нет</p>
              ) : (
                <div className="space-y-1.5">
                  {sharedFiles.slice(0, 10).map((m) => (
                    <a
                      key={m.id}
                      href={withSessionUrl(m.attachmentUrl) ?? "#"}
                      download={m.attachmentName ?? "file"}
                      className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs"
                    >
                      <FileText className="w-4 h-4 text-[#C8FF00] shrink-0" />
                      <span className="truncate flex-1 text-white/85">
                        {m.attachmentName ?? "Файл"}
                      </span>
                      <span className="text-[10px] font-mono text-white/40 shrink-0">
                        {formatBytes(m.attachmentSize)}
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            {isChannel && isAdmin && commentBans.length > 0 && (
              <div className="p-3 rounded-2xl bg-[#FF4D5E]/[0.06] border border-[#FF4D5E]/25 space-y-2">
                <div className="text-xs font-semibold text-[#FF9AA4] flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5" />
                  <span>Бан в комментариях ({commentBans.length})</span>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto mc-scroll">
                  {commentBans.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate text-white/80 font-mono text-[11px]">
                        @{b.username}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void unbanCommenter(activeConv.id, b.userId, b.username)
                        }
                        className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-[#C8FF00] hover:text-[#0A0C0F] text-[10px] font-semibold text-white cursor-pointer shrink-0"
                      >
                        Разбанить
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(activeConv.type === "group" || activeConv.type === "channel") && (
              <button
                type="button"
                onClick={() => void leaveConversation(activeConv)}
                className="w-full py-2.5 rounded-xl bg-[#FF4D5E]/12 hover:bg-[#FF4D5E]/20 border border-[#FF4D5E]/30 text-xs font-semibold text-[#FF7A87] cursor-pointer"
              >
                {isChannel ? "Отписаться от канала" : "Покинуть группу"}
              </button>
            )}
          </div>
        </aside>
        </>
      )}

      {/* Isolated Clip / Attach Sheet (Portal with dedicated frosted backdrop — zero overlap/bleed-through!) */}
      {showAttachMenu && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[68] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setShowAttachMenu(false)}
          >
            <div
              role="dialog"
              aria-label="Прикрепить вложение"
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm rounded-3xl mc-liquid-modal p-3 space-y-1 mc-animate-in mc-safe-bottom"
            >
              <div className="px-3 py-2 flex items-center justify-between border-b border-white/[0.08] mb-1">
                <span className="text-xs font-bold uppercase tracking-wider text-white/60">
                  Прикрепить
                </span>
                <button
                  type="button"
                  onClick={() => setShowAttachMenu(false)}
                  className="w-7 h-7 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  closeAllOverlays();
                  fileInputRef.current?.click();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl hover:bg-white/[0.08] text-sm text-white font-medium cursor-pointer transition-colors"
              >
                <span className="w-9 h-9 rounded-xl bg-[#C8FF00]/15 text-[#C8FF00] flex items-center justify-center">
                  <Paperclip className="w-4 h-4" />
                </span>
                <span>Фото или файл</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeAllOverlays();
                  setMediaPickerTab("gif");
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl hover:bg-white/[0.08] text-sm text-white font-medium cursor-pointer transition-colors"
              >
                <span className="w-9 h-9 rounded-xl bg-[#38BDF8]/15 text-[#38BDF8] flex items-center justify-center">
                  <Film className="w-4 h-4" />
                </span>
                <span>GIF-анимации</span>
                <span className="ml-auto text-[10px] font-mono text-[#38BDF8] bg-[#38BDF8]/12 px-2 py-0.5 rounded-full">
                  300
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeAllOverlays();
                  if (!user.isPremium) {
                    showToast("Анимированные и неоновые стикеры доступны только с MC Premium");
                    setProfileTab("premium");
                    return;
                  }
                  setMediaPickerTab("sticker");
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl hover:bg-white/[0.08] text-sm text-white font-medium cursor-pointer transition-colors"
              >
                <span className="w-9 h-9 rounded-xl bg-[#F472B6]/15 text-[#F472B6] flex items-center justify-center">
                  <Sticker className="w-4 h-4" />
                </span>
                <span>Аним. и неон стикеры</span>
                <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-mono text-[#C8FF00] bg-[#C8FF00]/14 px-2 py-0.5 rounded-full">
                  {!user.isPremium && <Lock className="w-2.5 h-2.5" />}
                  PRO
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeAllOverlays();
                  setShowPollModal(true);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl hover:bg-white/[0.08] text-sm text-white font-medium cursor-pointer transition-colors"
              >
                <span className="w-9 h-9 rounded-xl bg-[#22E58B]/15 text-[#22E58B] flex items-center justify-center">
                  <BarChart3 className="w-4 h-4" />
                </span>
                <span>Опрос или викторина</span>
              </button>

              {isChannel && isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      closeAllOverlays();
                      setScheduledModalTab("create");
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl hover:bg-white/[0.08] text-sm text-white font-medium cursor-pointer transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#38BDF8]/15 text-[#38BDF8] flex items-center justify-center">
                      <Clock className="w-4 h-4" />
                    </span>
                    <span>Пост на таймер</span>
                    {scheduledCount > 0 && (
                      <span className="ml-auto text-[10px] font-mono text-[#38BDF8] bg-[#38BDF8]/15 px-2 py-0.5 rounded-full">
                        {scheduledCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAllOverlays();
                      setShowGiveawayModal(true);
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#C8FF00]/10 hover:bg-[#C8FF00]/18 border border-[#C8FF00]/30 text-sm text-[#C8FF00] font-semibold cursor-pointer transition-colors mt-1"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#C8FF00] text-[#0A0C0F] flex items-center justify-center">
                      <Gift className="w-4 h-4" />
                    </span>
                    <span>Розыгрыши</span>
                    <span className="ml-auto text-[10px] font-mono bg-[#C8FF00]/20 px-2 py-0.5 rounded-full">
                      Канал
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Smooth Double-Tap / Long-Press / Right-Click Context Menu */}
      {contextMenu && contextMenuMsg && activeConv && (
        <MessageContextMenu
          message={contextMenuMsg}
          coords={contextMenu.coords}
          isChannel={isChannel}
          isSaved={isSaved}
          isPinned={activeConv.pinnedMessageId === contextMenuMsg.id}
          canPost={canPost}
          canEdit={
            (contextMenuMsg.senderId === user.id || (isChannel && isAdmin)) &&
            ["text", "image", "file", "giveaway"].includes(contextMenuMsg.kind)
          }
          canDelete={
            contextMenuMsg.senderId === user.id || isAdmin || isSaved
          }
          onClose={() => setContextMenu(null)}
          onReact={(em) => void toggleReaction(contextMenuMsg.id, em)}
          onOpenAllReactions={() => setFullReactionMsgId(contextMenuMsg.id)}
          onReply={() => {
            setReplyTo(contextMenuMsg);
            setEditingMsg(null);
            composerRef.current?.focus();
          }}
          onForward={() => setForwardMsg(contextMenuMsg)}
          onEdit={() => {
            setEditingMsg(contextMenuMsg);
            setReplyTo(null);
            setDraft(contextMenuMsg.content);
            composerRef.current?.focus();
          }}
          onCopyText={() =>
            void copyWithToast(
              stripFormattingTags(
                contextMenuMsg.content ||
                  contextMenuMsg.poll?.question ||
                  contextMenuMsg.giveaway?.conditions ||
                  ""
              ),
              "Текст скопирован"
            )
          }
          onCopyLink={() =>
            void copyWithToast(
              buildMessageLink(activeConv, contextMenuMsg.id),
              "Ссылка на сообщение скопирована!"
            )
          }
          onSaveToBookmarks={() => void saveMessageToBookmarks(contextMenuMsg)}
          onTogglePin={() =>
            void setPinnedMessage(
              activeConv.pinnedMessageId === contextMenuMsg.id
                ? null
                : contextMenuMsg.id
            )
          }
          onOpenComments={() => setCommentsPostId(contextMenuMsg.id)}
          onDelete={() => setDeleteTarget(contextMenuMsg)}
        />
      )}

      {/* Modals */}
      {showNewChat && (
        <NewChatModal
          contacts={contacts}
          initialMode={newChatMode}
          onClose={() => setShowNewChat(false)}
          onStartDirect={startDirect}
          onOpenBot={openBotConversation}
          onCallDirect={(uid) => callDirectUser(uid, "audio")}
          onCreateGroup={createGroup}
          onCreateChannel={createChannel}
          onJoinChannel={joinChannel}
          onOpenInviteSlug={(slug) => setPendingInviteSlug(slug)}
        />
      )}

      {pendingInviteSlug && (
        <InviteModal
          slug={pendingInviteSlug}
          onClose={() => {
            setPendingInviteSlug(null);
            clearPendingJoin();
          }}
          onJoined={async (convId) => {
            clearPendingJoin();
            await loadConversations(false);
            selectConversation(convId);
            showToast("Вы присоединились по ссылке!");
          }}
        />
      )}

      {showPollModal && (
        <PollModal onClose={() => setShowPollModal(false)} onSubmit={sendPoll} />
      )}

      {showChannelAdmins &&
        activeConv &&
        (activeConv.type === "channel" || activeConv.type === "group") &&
        isAdmin && (
          <ChannelAdminsModal
            conversation={activeConv}
            currentUser={user}
            onClose={() => setShowChannelAdmins(false)}
            onUpdated={() => loadConversations(false)}
            onToast={showToast}
          />
        )}

      {showCreateStory && user.isPremium && (
        <CreateStoryModal
          onClose={() => setShowCreateStory(false)}
          onPublished={loadStories}
          onToast={showToast}
        />
      )}

      {activeStoryGroupIdx !== null && storyGroups[activeStoryGroupIdx] && (
        <StoryViewerModal
          groups={storyGroups}
          initialGroupIndex={activeStoryGroupIdx}
          currentUser={user}
          onClose={() => {
            setActiveStoryGroupIdx(null);
            void loadStories();
          }}
          onRequirePremium={() => {
            setProfileTab("premium");
          }}
          onOpenCreate={() => {
            if (!user.isPremium) {
              setProfileTab("premium");
              return;
            }
            setShowCreateStory(true);
          }}
          onMarkedViewed={(storyId, viewsCount) => {
            setStoryGroups((prev) =>
              prev.map((g) => {
                const updatedStories = g.stories.map((s) =>
                  s.id === storyId ? { ...s, isViewedByMe: true, viewsCount } : s
                );
                const unseenCount = g.isMine
                  ? 0
                  : updatedStories.filter((s) => !s.isViewedByMe).length;
                return {
                  ...g,
                  stories: updatedStories,
                  unseenCount,
                  hasUnseen: unseenCount > 0,
                };
              })
            );
          }}
          onReacted={(storyId, reactions, myReactions) => {
            setStoryGroups((prev) =>
              prev.map((g) => ({
                ...g,
                stories: g.stories.map((s) =>
                  s.id === storyId ? { ...s, reactions, myReactions } : s
                ),
              }))
            );
          }}
          onDeleted={(storyId) => {
            setStoryGroups((prev) =>
              prev
                .map((g) => ({
                  ...g,
                  stories: g.stories.filter((s) => s.id !== storyId),
                }))
                .filter((g) => g.stories.length > 0)
            );
          }}
          onReplyToAuthor={replyToStoryAuthor}
          onToast={showToast}
        />
      )}

      {showGiveawayModal && (
        <GiveawayModal
          onClose={() => setShowGiveawayModal(false)}
          onSubmit={sendGiveaway}
        />
      )}

      {scheduledModalTab && activeConv && isChannel && isAdmin && (
        <ScheduledPostModal
          conversationId={activeConv.id}
          initialContent={scheduledModalTab === "create" ? draft : ""}
          initialTab={scheduledModalTab}
          isPremium={user.isPremium}
          onClose={() => setScheduledModalTab(null)}
          onCountChange={setScheduledCount}
          onCreated={async () => {
            setDraft("");
            await loadScheduledCount(activeConv.id);
          }}
          onPublishedNow={async () => {
            await loadMessages(activeConv.id, { poll: true });
            void loadConversations(false);
            window.requestAnimationFrame(() => scrollMessagesToBottom(true));
          }}
          onToast={showToast}
        />
      )}

      {mediaPickerTab && (
        <MediaPicker
          initialTab={mediaPickerTab}
          isPremium={user.isPremium}
          onRequirePremium={() => {
            closeAllOverlays();
            showToast("Анимированные и неоновые стикеры доступны только с MC Premium");
            setProfileTab("premium");
          }}
          onClose={() => setMediaPickerTab(null)}
          onPickGif={(g: GifItem) =>
            sendMediaMessage("gif", g.url, g.title, "", "image/gif")
          }
          onPickSticker={(s: StickerItem) =>
            sendMediaMessage(
              "sticker",
              s.src,
              s.title || `Стикер ${s.emoji}`,
              s.emoji,
              "image/svg+xml"
            )
          }
        />
      )}

      {fullReactionMsg && (
        <ReactionPickerModal
          isPremium={user.isPremium}
          onRequirePremium={() => {
            closeAllOverlays();
            setProfileTab("premium");
          }}
          selectedEmojis={Object.entries(fullReactionMsg.reactions ?? {})
            .filter(([, uids]) => uids.includes(user.id))
            .map(([em]) => em)}
          onPick={(em) => void toggleReaction(fullReactionMsg.id, em)}
          onClose={() => setFullReactionMsgId(null)}
        />
      )}

      {pendingPhoto && (
        <PhotoPreviewModal
          file={pendingPhoto}
          initialCaption={draft}
          sending={uploadingFile}
          onCancel={() => setPendingPhoto(null)}
          onSend={(cap) => uploadAndSendFile(pendingPhoto, cap)}
        />
      )}

      {forwardMsg && (
        <ForwardModal
          message={forwardMsg}
          conversations={conversations}
          onClose={() => setForwardMsg(null)}
          onForward={(targetId) => forwardMessageTo(forwardMsg, targetId)}
        />
      )}

      {commentsPost && activeConv && (
        <CommentsModal
          post={commentsPost}
          conversationId={activeConv.id}
          channelTitle={activeConv.title}
          currentUser={user}
          canModerate={isAdmin}
          ownerUserId={channelOwnerId}
          onClose={() => setCommentsPostId(null)}
          onCountChange={handleCommentCountChange}
          onBanChanged={() => void loadCommentBans(activeConv.id)}
          onToast={showToast}
        />
      )}

      {deleteTarget && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[75] bg-black/82 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setDeleteTarget(null)}
          >
            <div
              className="w-full max-w-xs rounded-3xl mc-liquid-modal p-6 text-center mc-animate-in"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-semibold text-white">
                {isSaved
                  ? "Удалить из «Избранного»?"
                  : isChannel
                    ? "Удалить пост из канала?"
                    : "Удалить сообщение для всех?"}
              </h3>
              <p className="text-xs text-white/50 mt-1.5 leading-relaxed">
                {isSaved
                  ? "Запись исчезнет без возможности восстановления."
                  : "Сообщение полностью исчезнет у всех участников."}
              </p>
              <div className="grid grid-cols-2 gap-2 mt-5">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={() => void confirmDeleteMessage(deleteTarget)}
                  className="py-2.5 rounded-xl bg-[#FF4D5E] hover:bg-[#ff6574] text-xs font-semibold text-white cursor-pointer"
                >
                  Удалить
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {profileTab && (
        <ProfileModal
          user={user}
          inviteCodeMeta={inviteCodeMeta}
          networkMemberCount={networkMemberCount}
          hasLegacyLink={hasLegacyLink}
          chatTheme={chatTheme}
          onChatThemeChange={handleThemeChange}
          fontStyle={fontStyle}
          onFontStyleChange={handleFontChange}
          installPrompt={installPrompt}
          onClearInstallPrompt={() => setInstallPrompt(null)}
          initialTab={profileTab}
          onClose={() => setProfileTab(null)}
          onUserUpdated={(updated) => {
            setUser(updated);
            showToast("Профиль обновлён");
          }}
          onBlocksUpdated={() => {
            void loadConversations(false);
          }}
          onOpenBot={openBotConversation}
          onLegacySynced={async (msg) => {
            await loadConversations(false);
            await loadContacts();
            if (activeConvIdRef.current) {
              await loadMessages(activeConvIdRef.current);
            }
            showToast(msg);
          }}
          onLogout={handleLogout}
          onToast={showToast}
        />
      )}

      {activeCall && (
        <CallOverlay
          call={activeCall.call}
          currentUser={user}
          isIncoming={activeCall.isIncoming}
          autoAnswer={activeCall.autoAnswer}
          onClosed={() => {
            dismissedCallsRef.current.add(activeCall.call.id);
            setActiveCall(null);
            void loadCalls();
          }}
        />
      )}

      {lightbox && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[80] bg-black/92 backdrop-blur-xl flex flex-col items-center justify-center p-4 mc-animate-in"
            onClick={() => setLightbox(null)}
          >
            <div
              className="absolute top-4 right-4 flex items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <a
                href={lightbox.url}
                download={lightbox.name}
                className="px-3.5 py-2 rounded-full bg-white/12 hover:bg-white/20 text-xs text-white inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать оригинал
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                title="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox.url}
              alt={lightbox.name}
              onClick={(e) => e.stopPropagation()}
              className="max-w-[94vw] max-h-[82vh] object-contain rounded-xl shadow-2xl"
            />
            {lightbox.caption && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-4 max-w-xl px-4 py-2 rounded-2xl bg-black/70 border border-white/10 text-xs sm:text-sm text-white/90 text-center"
              >
                {stripFormattingTags(lightbox.caption)}
              </div>
            )}
          </div>
        </ModalPortal>
      )}

      {toast && (
        <ModalPortal>
          <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-full mc-liquid-dock border-[#C8FF00]/50 text-xs font-semibold text-white shadow-[0_12px_40px_rgba(0,0,0,0.75)] mc-animate-in max-w-[92vw] truncate">
            {toast}
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
