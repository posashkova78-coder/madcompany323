"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Ban,
  BellRing,
  Bot,
  Camera,
  Check,
  Download,
  ExternalLink,
  Eye,
  Forward,
  ImagePlus,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Palette,
  Phone,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Avatar } from "@/components/BrandAndAvatar";
import { RichText } from "@/components/RichTextAndComposer";
import { ModalPortal, StyledName } from "@/components/StyledText";
import {
  apiFetch,
  compressImage,
  extractInviteSlug,
  formatFullDateTime,
  formatTime,
  formatViews,
  pluralComments,
  pluralMembers,
  pluralSubscribers,
} from "@/lib/client-utils";
import {
  getCurrentPushSubscription,
  isPushSupported,
  isPwaStandalone,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from "@/lib/pwa";
import {
  getNameFontClass,
  NAME_FONT_CATALOG,
  PREMIUM_TEXT_COLORS,
  stripFormattingTags,
} from "@/lib/text-format";
import type {
  BlockedUserDTO,
  ChatTheme,
  CommentDTO,
  ConversationDTO,
  DiscoverChannelDTO,
  FontStyle,
  InviteCodeMeta,
  InvitePreviewDTO,
  InvitePrivacy,
  MessageDTO,
  NameFontStyle,
  PublicUser,
} from "@/lib/types";

export type NewChatMode = "direct" | "group" | "channel" | "join";
export type ProfileTab = "profile" | "theme" | "pwa" | "calls" | "premium" | "security";

const PROFILE_COLORS = [
  "#C8FF00",
  "#22E58B",
  "#8B7CFF",
  "#38BDF8",
  "#FF7A59",
  "#F472B6",
];

const STATUS_EMOJIS = [
  "⚡", "🔥", "🎧", "💻", "🚀", "🌙",
  "💎", "🎮", "☕", "🖤", "✨", "✈️",
];

const PREMIUM_PAYMENT_URL = "https://www.donationalerts.com/r/NoUser69";

const FONT_OPTIONS: Array<{
  id: FontStyle;
  title: string;
  hint: string;
  previewClass: string;
}> = [
  { id: "system", title: "MC · Inter", hint: "Фирменный шрифт", previewClass: "mc-font-system" },
  { id: "apple", title: "Apple · SF", hint: "SF на iPhone и Mac", previewClass: "mc-font-apple" },
  {
    id: "android",
    title: "Android · Roboto",
    hint: "Roboto на любом устройстве",
    previewClass: "mc-font-android",
  },
];

const THEME_OPTIONS: Array<{
  id: ChatTheme;
  name: string;
  desc: string;
  previewClass: string;
}> = [
  {
    id: "obsidian",
    name: "Обсидиан",
    desc: "Liquid Glass и мягкий неон",
    previewClass: "mc-theme-obsidian",
  },
  {
    id: "lime-glow",
    name: "Неон-лайм",
    desc: "Кислотное свечение и мята",
    previewClass: "mc-theme-lime-glow",
  },
  {
    id: "aurora",
    name: "Ночная Аврора",
    desc: "Северное сияние и стекло",
    previewClass: "mc-theme-aurora",
  },
  {
    id: "cyber-grid",
    name: "Кибер-сетка",
    desc: "Архитектурный минимализм",
    previewClass: "mc-theme-cyber-grid",
  },
  {
    id: "deep-space",
    name: "Глубокий космос",
    desc: "Звёздное небо и неон",
    previewClass: "mc-theme-deep-space",
  },
];

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function NewChatModal({
  contacts,
  initialMode = "direct",
  onClose,
  onStartDirect,
  onOpenBot,
  onCallDirect,
  onCreateGroup,
  onCreateChannel,
  onJoinChannel,
  onOpenInviteSlug,
}: {
  contacts: PublicUser[];
  initialMode?: NewChatMode;
  onClose: () => void;
  onStartDirect: (userId: string) => Promise<void>;
  onOpenBot: () => Promise<void>;
  onCallDirect: (userId: string) => Promise<void>;
  onCreateGroup: (
    title: string,
    description: string,
    memberIds: string[],
    avatarUrl: string | null
  ) => Promise<void>;
  onCreateChannel: (
    title: string,
    description: string,
    memberIds: string[],
    avatarUrl: string | null
  ) => Promise<void>;
  onJoinChannel: (channelId: string) => Promise<void>;
  onOpenInviteSlug: (slug: string) => void;
}) {
  const [mode, setMode] = useState<NewChatMode>(initialMode);
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inviteInput, setInviteInput] = useState("");
  const [channels, setChannels] = useState<DiscoverChannelDTO[]>([]);
  const [exactLookup, setExactLookup] = useState<PublicUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (mode !== "channel") return;
    const controller = new AbortController();
    apiFetch("/api/conversations?discover=channels", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!controller.signal.aborted && Array.isArray(d?.channels)) {
          setChannels(d.channels);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [mode]);

  // Privacy-safe exact @username lookup only in "direct" tab when user enters 3+ chars
  useEffect(() => {
    const q = search.trim().replace(/^@+/, "").toLowerCase();
    if (mode !== "direct" || q.length < 3 || !/^[a-z0-9_]{3,28}$/.test(q)) {
      const t = window.setTimeout(() => setExactLookup([]), 0);
      return () => window.clearTimeout(t);
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiFetch(`/api/users?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!controller.signal.aborted && Array.isArray(d?.users)) {
            setExactLookup(d.users);
          }
        })
        .catch(() => {});
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [mode, search]);

  const humanContacts = useMemo(
    () => contacts.filter((u) => !u.isBot),
    [contacts]
  );

  const filteredContacts = useMemo(() => {
    const q = search.trim().replace(/^@+/, "").toLowerCase();
    if (!q) return contacts.slice(0, 60);
    const base = contacts.filter(
      (u) =>
        stripFormattingTags(u.displayName).toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q)
    );
    const seen = new Set(base.map((u) => u.id));
    for (const u of exactLookup) {
      if (!seen.has(u.id)) {
        base.push(u);
        seen.add(u.id);
      }
    }
    return base.slice(0, 60);
  }, [contacts, exactLookup, search]);

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    try {
      const compressed = await compressImage(file, {
        maxDimension: 512,
        quality: 0.88,
        maxRawBytes: 450_000,
      });
      const fd = new FormData();
      fd.append("file", compressed);
      const res = await apiFetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Не удалось загрузить обложку");
        return;
      }
      setAvatarUrl(data.url);
    } catch {
      setError("Ошибка при загрузке фото");
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleOpenDirect(userId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onStartDirect(userId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось открыть чат");
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenBotClick() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onOpenBot();
      onClose();
    } catch {
      setError("Не удалось открыть бота");
    } finally {
      setBusy(false);
    }
  }

  async function handleCallUser(userId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCallDirect(userId);
      onClose();
    } catch {
      setError("Не удалось начать звонок");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (title.trim().length < 2) {
      setError("Название должно содержать минимум 2 символа");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === "group") {
        await onCreateGroup(title.trim(), description.trim(), selectedIds, avatarUrl);
      } else {
        await onCreateChannel(title.trim(), description.trim(), selectedIds, avatarUrl);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось создать");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubscribeChannel(id: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onJoinChannel(id);
      onClose();
    } catch {
      setError("Не удалось подписаться на канал");
    } finally {
      setBusy(false);
    }
  }

  function handleJoinByLink(e: React.FormEvent) {
    e.preventDefault();
    const slug = extractInviteSlug(inviteInput);
    if (!slug) {
      setError("Вставьте ссылку вида https://.../?join=mc_xxxxxxxxxx или код приглашения");
      return;
    }
    onClose();
    onOpenInviteSlug(slug);
  }

  function toggleMember(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-lg rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-6 py-4 border-b border-white/[0.09] flex items-center justify-between">
            <h3 className="mc-font-display text-base font-semibold text-white">
              {mode === "direct"
                ? "Новый диалог"
                : mode === "group"
                  ? "Новая группа"
                  : mode === "channel"
                    ? "Создать канал"
                    : "Войти по ссылке"}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 max-h-[80vh] overflow-y-auto mc-scroll">
            <div className="grid grid-cols-4 p-1 rounded-2xl bg-black/45 border border-white/[0.08] mb-4 gap-1">
              {[
                { id: "direct" as const, label: "Чат", icon: MessageCircle },
                { id: "group" as const, label: "Группа", icon: Users },
                { id: "channel" as const, label: "Канал", icon: Megaphone },
                { id: "join" as const, label: "Ссылка", icon: Link2 },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMode(item.id);
                      setError(null);
                    }}
                    className={`py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                      mode === item.id
                        ? "bg-[#C8FF00] text-[#0A0C0F] shadow-[0_4px_14px_rgba(200,255,0,0.3)]"
                        : "text-white/55 hover:text-white"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-[#FF4D5E]/12 border border-[#FF4D5E]/30 text-xs text-[#FF8591]">
                {error}
              </div>
            )}

            {mode === "direct" && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-white/35 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Найти по @юзернейму или нику..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#131924] border border-white/[0.09] focus:border-[#C8FF00]/70 text-sm text-white placeholder:text-white/30 outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOpenBotClick()}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#C8FF00]/[0.07] hover:bg-[#C8FF00]/[0.13] border border-[#C8FF00]/30 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name="MC PREMIUM" size="sm" isBot />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <span>MC PREMIUM</span>
                        <span className="text-[9px] px-1.5 py-[1px] rounded bg-[#C8FF00]/20 text-[#C8FF00] font-bold">
                          BOT
                        </span>
                      </div>
                      <div className="text-[10px] text-white/50 truncate">
                        Оплата подписки · 199 рублей
                      </div>
                    </div>
                  </div>
                  <Bot className="w-4 h-4 text-[#C8FF00] shrink-0" />
                </button>

                <div className="space-y-1.5 max-h-64 overflow-y-auto mc-scroll">
                  {!search.trim() && humanContacts.length > 0 && (
                    <div className="px-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                      Ваши собеседники
                    </div>
                  )}
                  {filteredContacts.filter((u) => !u.isBot).length === 0 ? (
                    <div className="py-7 px-3 text-center text-xs text-white/45 leading-relaxed">
                      {!search.trim()
                        ? "В целях конфиденциальности здесь отображаются только те, с кем у вас была переписка. Чтобы написать новому человеку, введите его точный @юзернейм."
                        : "Никого не найдено. Проверьте точный @юзернейм."}
                    </div>
                  ) : (
                    filteredContacts
                      .filter((u) => !u.isBot)
                      .map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] transition-colors"
                        >
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleOpenDirect(u.id)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <Avatar
                              name={u.displayName}
                              src={u.avatarUrl}
                              color={u.avatarColor}
                              size="sm"
                              status={u.status}
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-white truncate flex items-center gap-1">
                                <StyledName
                                  text={u.displayName}
                                  font={u.nameFont}
                                  color={u.nameColor}
                                  isPremium={u.isPremium}
                                />
                                {u.statusEmoji ? <span>{u.statusEmoji}</span> : null}
                              </div>
                              <div className="text-[11px] font-mono text-white/45 truncate">
                                @{u.username}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {u.allowCalls && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleCallUser(u.id)}
                                className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-[#C8FF00]/20 text-white/70 hover:text-[#C8FF00] flex items-center justify-center cursor-pointer"
                                title="Позвонить"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleOpenDirect(u.id)}
                              className="px-3 py-1.5 rounded-xl mc-neon-lime-btn text-xs font-bold cursor-pointer"
                            >
                              Написать
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            )}

            {(mode === "group" || mode === "channel") && (
              <div className="space-y-4">
                <form onSubmit={handleCreateSubmit} className="space-y-3.5">
                  <div className="flex items-center gap-3.5">
                    <div className="relative shrink-0">
                      <Avatar
                        name={title || (mode === "channel" ? "Канал" : "Группа")}
                        src={avatarUrl}
                        color="#C8FF00"
                        size="lg"
                        isGroup={mode === "group"}
                        isChannel={mode === "channel"}
                      />
                      <button
                        type="button"
                        disabled={uploadingCover}
                        onClick={() => fileRef.current?.click()}
                        className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#C8FF00] text-[#0A0C0F] flex items-center justify-center shadow cursor-pointer"
                        title="Загрузить обложку"
                      >
                        <Camera className="w-3 h-3" />
                      </button>
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleCoverUpload}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={
                          mode === "channel" ? "Название канала" : "Название группы"
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/75 text-sm text-white placeholder:text-white/30 outline-none"
                      />
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    maxLength={300}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Описание (необязательно)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.09] focus:border-[#C8FF00]/70 text-xs text-white placeholder:text-white/30 outline-none resize-none"
                  />

                  {humanContacts.length > 0 ? (
                    <div>
                      <div className="text-[11px] text-white/50 mb-1.5">
                        {mode === "channel"
                          ? "Добавить из ваших переписок (необязательно)"
                          : "Добавить участников из переписок (необязательно)"}
                      </div>
                      <div className="max-h-36 overflow-y-auto mc-scroll space-y-1 p-1.5 rounded-xl bg-black/35 border border-white/[0.07]">
                        {humanContacts.slice(0, 60).map((u) => {
                          const linkOnly = u.invitePrivacy !== "everyone";
                          const checked = selectedIds.includes(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              disabled={linkOnly}
                              onClick={() => !linkOnly && toggleMember(u.id)}
                              title={
                                linkOnly
                                  ? "Разрешает приглашения только по ссылке"
                                  : undefined
                              }
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                                linkOnly
                                  ? "opacity-55 cursor-not-allowed"
                                  : checked
                                    ? "bg-[#C8FF00]/15 cursor-pointer"
                                    : "hover:bg-white/[0.05] cursor-pointer"
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <Avatar
                                  name={u.displayName}
                                  src={u.avatarUrl}
                                  color={u.avatarColor}
                                  size="xs"
                                />
                                <StyledName
                                  text={u.displayName}
                                  font={u.nameFont}
                                  className="text-xs text-white"
                                />
                                <span className="text-[10px] font-mono text-white/35 truncate">
                                  @{u.username}
                                </span>
                              </span>
                              {linkOnly ? (
                                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-white/60 shrink-0">
                                  по ссылке
                                </span>
                              ) : (
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                    checked
                                      ? "bg-[#C8FF00] border-[#C8FF00] text-[#0A0C0F]"
                                      : "border-white/25"
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-white/45 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                      В целях конфиденциальности здесь отображаются только те, с кем у вас была переписка. После создания вы сможете пригласить людей по ссылке.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy || uploadingCover}
                    className="w-full py-3 rounded-2xl mc-neon-lime-btn disabled:opacity-50 text-sm font-bold cursor-pointer transition-all"
                  >
                    {busy
                      ? "Создание..."
                      : mode === "channel"
                        ? "Создать канал"
                        : "Создать группу"}
                  </button>
                </form>

                {mode === "channel" && channels.length > 0 && (
                  <div className="pt-3 border-t border-white/[0.08]">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-white/40 mb-2">
                      Каналы сети
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto mc-scroll">
                      {channels.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06]"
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
                            disabled={busy}
                            onClick={() => void handleSubscribeChannel(ch.id)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer shrink-0 ${
                              ch.isMember
                                ? "bg-white/10 text-white hover:bg-white/15"
                                : "mc-neon-lime-btn"
                            }`}
                          >
                            {ch.isMember ? "Открыть" : "Вступить"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {mode === "join" && (
              <form onSubmit={handleJoinByLink} className="space-y-4">
                <div>
                  <label className="block text-xs text-white/65 mb-1.5">
                    Ссылка-приглашение или код
                  </label>
                  <input
                    type="text"
                    value={inviteInput}
                    onChange={(e) => setInviteInput(e.target.value)}
                    placeholder="https://.../?join=mc_xxxxxxxxxx"
                    className="w-full px-3.5 py-3 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/75 text-sm font-mono text-white placeholder:text-white/25 outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 rounded-2xl mc-neon-lime-btn text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  Открыть приглашение
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export function InviteModal({
  slug,
  onClose,
  onJoined,
}: {
  slug: string;
  onClose: () => void;
  onJoined: (conversationId: string) => Promise<void>;
}) {
  const [invite, setInvite] = useState<InvitePreviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/invites/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error ?? "Приглашение не найдено");
          return;
        }
        setInvite(data.invite ?? null);
      })
      .catch(() => {
        if (!cancelled) setError("Ошибка сети");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  async function handleJoin() {
    if (!invite || joining) return;
    setJoining(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/invites/${encodeURIComponent(slug)}`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Не удалось вступить");
        return;
      }
      await onJoined(data.conversationId);
      onClose();
    } catch {
      setError("Ошибка сети");
    } finally {
      setJoining(false);
    }
  }

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-sm rounded-3xl mc-liquid-modal p-6 text-center relative mc-animate-in"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {loading ? (
            <div className="py-10 text-xs text-white/50">Проверка приглашения...</div>
          ) : error || !invite ? (
            <div className="py-6 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#FF4D5E]/15 text-[#FF8591] flex items-center justify-center mx-auto">
                <Link2 className="w-6 h-6" />
              </div>
              <p className="text-sm text-white/85">{error ?? "Приглашение не найдено"}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                Закрыть
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <Avatar
                name={invite.title}
                src={invite.avatarUrl}
                color={invite.avatarColor}
                size="xl"
                isChannel={invite.type === "channel"}
                isGroup={invite.type === "group"}
              />
              <span className="mt-3 px-2.5 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-medium text-white/60 uppercase tracking-wider">
                {invite.type === "channel" ? "Канал" : "Группа"}
              </span>
              <h3 className="mc-font-display text-lg font-semibold text-white mt-2">
                <StyledName text={invite.title} />
              </h3>
              <p className="text-xs text-white/45 mt-0.5">
                {invite.type === "channel"
                  ? pluralSubscribers(invite.memberCount)
                  : pluralMembers(invite.memberCount)}
              </p>
              {invite.description && (
                <p className="text-xs text-white/65 mt-3 leading-relaxed">
                  {stripFormattingTags(invite.description)}
                </p>
              )}
              <button
                type="button"
                disabled={joining}
                onClick={() => void handleJoin()}
                className="mt-6 w-full py-3.5 rounded-2xl mc-neon-lime-btn active:scale-[0.99] disabled:opacity-50 text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {joining
                  ? "Подключение..."
                  : invite.isMember
                    ? "Открыть"
                    : invite.type === "channel"
                      ? "Подписаться на канал"
                      : "Вступить в группу"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}

export function ForwardModal({
  message,
  conversations,
  onClose,
  onForward,
}: {
  message: MessageDTO;
  conversations: ConversationDTO[];
  onClose: () => void;
  onForward: (targetConversationId: string) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [sendingTo, setSendingTo] = useState<string | null>(null);

  const writable = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((c) => {
      if (c.type === "channel" && c.myRole === "member") return false;
      if (c.isBlockedByMe || c.isBlockedByPeer) return false;
      if (!q) return true;
      return stripFormattingTags(c.title).toLowerCase().includes(q);
    });
  }, [conversations, query]);

  async function pick(id: string) {
    setSendingTo(id);
    try {
      await onForward(id);
      onClose();
    } finally {
      setSendingTo(null);
    }
  }

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-white/[0.09] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Forward className="w-4 h-4 text-[#C8FF00]" />
              <h3 className="text-sm font-semibold text-white">Переслать сообщение</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3">
            <div className="px-3 py-2 rounded-xl bg-white/[0.04] border-l-2 border-[#C8FF00] text-xs text-white/75 truncate">
              {stripFormattingTags(
                message.content ||
                  message.poll?.question ||
                  message.giveaway?.conditions ||
                  message.attachmentName ||
                  "Вложение",
                true
              )}
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск чата..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#131924] border border-white/[0.09] focus:border-[#C8FF00]/65 text-xs text-white placeholder:text-white/30 outline-none"
              />
            </div>

            <div className="max-h-72 overflow-y-auto mc-scroll space-y-1">
              {writable.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={sendingTo !== null}
                  onClick={() => void pick(c.id)}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/[0.07] transition-colors text-left cursor-pointer disabled:opacity-50"
                >
                  <Avatar
                    name={c.title}
                    src={c.avatarUrl}
                    color={c.avatarColor}
                    size="sm"
                    isSaved={c.type === "saved"}
                    isGroup={c.type === "group"}
                    isChannel={c.type === "channel"}
                    isBot={c.peerUser?.isBot}
                  />
                  <StyledName
                    text={c.title}
                    font={c.peerUser?.nameFont}
                    isBot={c.peerUser?.isBot}
                    className="flex-1 text-sm text-white"
                  />
                  {sendingTo === c.id && (
                    <span className="w-4 h-4 border-2 border-white/20 border-t-[#C8FF00] rounded-full animate-spin" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export function CommentsModal({
  post,
  conversationId,
  channelTitle,
  currentUser,
  canModerate,
  ownerUserId,
  onClose,
  onCountChange,
  onBanChanged,
  onToast,
}: {
  post: MessageDTO;
  conversationId: string;
  channelTitle: string;
  currentUser: PublicUser;
  canModerate: boolean;
  ownerUserId?: string | null;
  onClose: () => void;
  onCountChange: (messageId: string, count: number) => void;
  onBanChanged?: () => void;
  onToast?: (msg: string) => void;
}) {
  const [comments, setComments] = useState<CommentDTO[]>([]);
  const [isBanned, setIsBanned] = useState(false);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [menuState, setMenuState] = useState<{
    comment: CommentDTO;
    x: number;
    y: number;
  } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<{ x: number; y: number } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadComments = useCallback(async () => {
    const res = await apiFetch(`/api/messages/${post.id}/comments`);
    if (!res.ok) return;
    const data = await res.json();
    const list: CommentDTO[] = data.comments ?? [];
    setComments(list);
    setIsBanned(Boolean(data.isBannedFromComments));
    onCountChange(post.id, list.length);
  }, [onCountChange, post.id]);

  useEffect(() => {
    let cancelled = false;
    const t = window.setTimeout(async () => {
      await loadComments();
      if (!cancelled) setLoading(false);
    }, 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadComments();
    }, 3500);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      window.clearInterval(timer);
    };
  }, [loadComments]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (menuState) setMenuState(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuState, onClose]);

  function clearHold() {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
  }

  function openAdminMenu(comment: CommentDTO, x: number, y: number) {
    if (!canModerate) return;
    clearHold();
    try {
      window.getSelection()?.removeAllRanges();
      navigator.vibrate?.(14);
    } catch {
      // ignore
    }
    setMenuState({ comment, x, y });
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content || sending || isBanned) return;
    setSending(true);
    try {
      const res = await apiFetch(`/api/messages/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === "COMMENT_BANNED") setIsBanned(true);
        onToast?.(data?.error ?? "Не удалось отправить комментарий");
        return;
      }
      setText("");
      await loadComments();
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(commentId: string) {
    setMenuState(null);
    const res = await apiFetch(`/api/comments/${commentId}`, { method: "DELETE" });
    if (res.ok) {
      setComments((prev) => {
        const next = prev.filter((c) => c.id !== commentId);
        onCountChange(post.id, next.length);
        return next;
      });
      onToast?.("Комментарий удалён");
    } else {
      const d = await res.json().catch(() => ({}));
      onToast?.(d?.error ?? "Не удалось удалить комментарий");
    }
  }

  async function handleBanUser(comment: CommentDTO) {
    setMenuState(null);
    const res = await apiFetch(
      `/api/conversations/${encodeURIComponent(conversationId)}/comment-bans`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: comment.senderId }),
      }
    );
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      onToast?.(
        `@${comment.sender.username} забанен в комментариях этого канала`
      );
      onBanChanged?.();
    } else {
      onToast?.(d?.error ?? "Не удалось забанить пользователя");
    }
  }

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
        onClick={() => {
          if (menuState) setMenuState(null);
          else onClose();
        }}
      >
        <div
          className="w-full sm:max-w-lg h-[84vh] sm:h-[76vh] rounded-t-3xl sm:rounded-3xl mc-liquid-modal flex flex-col overflow-hidden mc-animate-in"
          onClick={(e) => {
            e.stopPropagation();
            if (menuState) setMenuState(null);
          }}
        >
          <div className="px-5 py-4 border-b border-white/[0.09] flex items-center justify-between shrink-0">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white truncate">
                Комментарии · {pluralComments(comments.length)}
              </h3>
              <p className="text-[11px] text-white/45 truncate">
                <StyledName text={channelTitle} />
                {canModerate ? " · удерживайте для модерации" : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-5 py-3 bg-black/35 border-b border-white/[0.07] text-xs text-white/75 shrink-0">
            <div className="line-clamp-2">
              {stripFormattingTags(
                post.content ||
                  post.poll?.question ||
                  post.giveaway?.conditions ||
                  post.attachmentName ||
                  "Пост",
                true
              )}
            </div>
            <div className="flex items-center gap-3 mt-1.5 text-[10px] font-mono text-white/40">
              <span className="inline-flex items-center gap-1">
                <Eye className="w-3 h-3" />
                {formatViews(post.viewsCount)}
              </span>
              <span>{formatTime(post.createdAt)}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto mc-scroll p-4 space-y-3">
            {loading ? (
              <div className="py-10 text-center text-xs text-white/45">Загрузка...</div>
            ) : comments.length === 0 ? (
              <div className="py-12 text-center text-xs text-white/45">
                Комментариев пока нет — напишите первым!
              </div>
            ) : (
              comments.map((c) => {
                const isOwn = c.senderId === currentUser.id;
                return (
                  <div
                    key={c.id}
                    className={`flex items-start gap-2.5 group mc-message-pressable ${
                      canModerate ? "select-none" : ""
                    }`}
                    onPointerDown={(e) => {
                      if (!canModerate) return;
                      if (e.pointerType === "mouse" && e.button !== 0) return;
                      holdStartRef.current = { x: e.clientX, y: e.clientY };
                      clearHold();
                      holdStartRef.current = { x: e.clientX, y: e.clientY };
                      holdTimerRef.current = window.setTimeout(() => {
                        if (holdStartRef.current) {
                          openAdminMenu(c, holdStartRef.current.x, holdStartRef.current.y);
                        }
                      }, 420);
                    }}
                    onPointerMove={(e) => {
                      if (!holdStartRef.current) return;
                      if (
                        Math.abs(e.clientX - holdStartRef.current.x) > 12 ||
                        Math.abs(e.clientY - holdStartRef.current.y) > 12
                      ) {
                        clearHold();
                      }
                    }}
                    onPointerUp={clearHold}
                    onPointerCancel={clearHold}
                    onContextMenu={(e) => {
                      if (!canModerate) return;
                      e.preventDefault();
                      e.stopPropagation();
                      openAdminMenu(c, e.clientX, e.clientY);
                    }}
                  >
                    <Avatar
                      name={c.sender.displayName}
                      src={c.sender.avatarUrl}
                      color={c.sender.avatarColor}
                      size="sm"
                      isBot={c.sender.isBot}
                    />
                    <div className="flex-1 min-w-0 rounded-2xl rounded-tl-sm mc-liquid-bubble-in px-3.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          style={
                            !c.sender.nameColor
                              ? { color: c.sender.avatarColor }
                              : undefined
                          }
                          className="text-xs font-semibold truncate flex items-center gap-1"
                        >
                          <StyledName
                            text={c.sender.displayName}
                            font={c.sender.nameFont}
                            color={c.sender.nameColor}
                            isPremium={c.sender.isPremium}
                            isBot={c.sender.isBot}
                          />
                          {c.sender.statusEmoji ? <span>{c.sender.statusEmoji}</span> : null}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono text-white/35">
                            {formatTime(c.createdAt)}
                          </span>
                          {canModerate ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                openAdminMenu(c, rect.left, rect.bottom);
                              }}
                              className="opacity-70 hover:opacity-100 text-white/55 hover:text-[#C8FF00] cursor-pointer"
                              title="Модерация комментария"
                            >
                              <MoreHorizontal className="w-3.5 h-3.5" />
                            </button>
                          ) : isOwn ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDelete(c.id);
                              }}
                              className="opacity-65 hover:opacity-100 text-white/45 hover:text-[#FF7A87] cursor-pointer"
                              title="Удалить свой комментарий"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="text-sm text-white/90 whitespace-pre-wrap break-words mt-0.5">
                        <RichText text={c.content} isOutgoing={false} />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {isBanned && !canModerate ? (
            <div className="p-3.5 border-t border-white/[0.09] bg-[#FF4D5E]/10 text-center text-xs font-medium text-[#FF9AA4] shrink-0 mc-safe-bottom">
              🚫 Вы забанены в комментариях этого канала администратором
            </div>
          ) : (
            <form
              onSubmit={handleSend}
              className="p-3 border-t border-white/[0.09] flex items-center gap-2 shrink-0 mc-safe-bottom"
            >
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Написать комментарий..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/70 text-sm text-white placeholder:text-white/30 outline-none"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="w-10 h-10 rounded-xl mc-neon-lime-btn disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>

        {/* Admin-only hold/context menu for comments */}
        {canModerate && menuState && (
          <div
            className="fixed inset-0 z-[76] bg-black/40"
            onClick={(e) => {
              e.stopPropagation();
              setMenuState(null);
            }}
          >
            <div
              role="menu"
              onClick={(e) => e.stopPropagation()}
              style={{
                left: Math.max(
                  12,
                  Math.min(
                    (typeof window !== "undefined" ? window.innerWidth : 400) - 244,
                    menuState.x - 116
                  )
                ),
                top: Math.max(
                  12,
                  Math.min(
                    (typeof window !== "undefined" ? window.innerHeight : 700) - 140,
                    menuState.y - 20
                  )
                ),
                width: 232,
              }}
              className="fixed z-[77] mc-liquid-menu rounded-2xl p-1.5 space-y-0.5 mc-context-pop text-xs"
            >
              <div className="px-3 py-1.5 text-[10px] font-mono text-white/45 border-b border-white/[0.07] truncate">
                @{menuState.comment.sender.username}
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleDelete(menuState.comment.id)}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-[#FF4D5E]/18 text-[#FF8591] font-medium cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Удалить сообщение</span>
              </button>
              {menuState.comment.senderId !== currentUser.id &&
                menuState.comment.senderId !== ownerUserId && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleBanUser(menuState.comment)}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-[#FF4D5E]/25 text-[#FF4D5E] font-semibold cursor-pointer transition-colors"
                  >
                    <Ban className="w-4 h-4" />
                    <span>Забанить пользователя</span>
                  </button>
                )}
            </div>
          </div>
        )}
      </div>
    </ModalPortal>
  );
}

export function ProfileModal({
  user,
  inviteCodeMeta,
  networkMemberCount,
  hasLegacyLink,
  chatTheme,
  onChatThemeChange,
  fontStyle,
  onFontStyleChange,
  installPrompt,
  onClearInstallPrompt,
  initialTab = "profile",
  onClose,
  onUserUpdated,
  onBlocksUpdated,
  onOpenBot,
  onLegacySynced,
  onLogout,
  onToast,
}: {
  user: PublicUser;
  inviteCodeMeta: InviteCodeMeta | null;
  networkMemberCount: number;
  hasLegacyLink: boolean;
  chatTheme: ChatTheme;
  onChatThemeChange: (theme: ChatTheme) => void;
  fontStyle: FontStyle;
  onFontStyleChange: (font: FontStyle) => void;
  installPrompt: BeforeInstallPromptEvent | null;
  onClearInstallPrompt: () => void;
  initialTab?: ProfileTab;
  onClose: () => void;
  onUserUpdated: (u: PublicUser) => void;
  onBlocksUpdated: () => void;
  onOpenBot: () => Promise<void>;
  onLegacySynced: (message: string) => Promise<void>;
  onLogout: (goRegister: boolean) => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const [displayName, setDisplayName] = useState(stripFormattingTags(user.displayName));
  const [nameFont, setNameFont] = useState<NameFontStyle>(
    user.isPremium ? user.nameFont ?? "default" : "default"
  );
  const [nameColor, setNameColor] = useState<string | null>(
    user.isPremium ? user.nameColor ?? null : null
  );
  const [roleTitle, setRoleTitle] = useState(user.roleTitle);
  const [bio, setBio] = useState(user.bio);
  const [statusEmoji, setStatusEmoji] = useState<string | null>(user.statusEmoji ?? null);
  const [allowCalls, setAllowCalls] = useState(user.allowCalls);
  const [invitePrivacy, setInvitePrivacy] = useState<InvitePrivacy>(
    user.invitePrivacy ?? "link"
  );
  const [savingCalls, setSavingCalls] = useState(false);
  const [savingInvitePrivacy, setSavingInvitePrivacy] = useState(false);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [syncingLegacy, setSyncingLegacy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // PWA & Web Push state
  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [standalone, setStandalone] = useState(false);

  // Blacklist state
  const [blockedList, setBlockedList] = useState<BlockedUserDTO[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (tab !== "pwa") return;
    let active = true;
    const supported = isPushSupported();
    const isPwa = isPwaStandalone();
    const t = window.setTimeout(async () => {
      if (!active) return;
      setPushSupported(supported);
      setStandalone(isPwa);
      if (supported) {
        const sub = await getCurrentPushSubscription();
        if (active) setPushEnabled(Boolean(sub));
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [tab]);

  useEffect(() => {
    if (tab !== "calls") return;
    let active = true;
    const t = window.setTimeout(async () => {
      if (!active) return;
      setLoadingBlocks(true);
      try {
        const res = await apiFetch("/api/blocks");
        if (res.ok && active) {
          const data = await res.json();
          setBlockedList(data.blocked ?? []);
        }
      } finally {
        if (active) setLoadingBlocks(false);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [tab]);

  async function patchAvatar(url: string | null, color?: string) {
    const res = await apiFetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ avatarUrl: url, ...(color ? { avatarColor: color } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.user) onUserUpdated(data.user);
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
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
        setError(data.error ?? "Не удалось загрузить фото");
        return;
      }
      setAvatarUrl(data.url);
      await patchAvatar(data.url);
    } catch {
      setError("Ошибка сети при загрузке аватара");
    } finally {
      setUploading(false);
    }
  }

  async function handleRemoveAvatar() {
    setAvatarUrl(null);
    await patchAvatar(null, avatarColor);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          nameFont: user.isPremium ? nameFont : "default",
          nameColor: user.isPremium ? nameColor : null,
          roleTitle,
          bio,
          statusEmoji,
          avatarColor,
          avatarUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Не удалось сохранить профиль");
        return;
      }
      onUserUpdated(data.user);
      setSavedFlag(true);
      window.setTimeout(() => setSavedFlag(false), 2000);
    } catch {
      setError("Ошибка сети");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleCalls() {
    if (savingCalls) return;
    const next = !allowCalls;
    setAllowCalls(next);
    setSavingCalls(true);
    setError(null);
    try {
      const res = await apiFetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowCalls: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        throw new Error(data.error ?? "Не удалось сохранить настройку звонков");
      }
      onUserUpdated(data.user);
    } catch (err) {
      setAllowCalls(!next);
      setError(err instanceof Error ? err.message : "Ошибка сети");
    } finally {
      setSavingCalls(false);
    }
  }

  async function handleChangeInvitePrivacy(next: InvitePrivacy) {
    if (savingInvitePrivacy || next === invitePrivacy) return;
    const prev = invitePrivacy;
    setInvitePrivacy(next);
    setSavingInvitePrivacy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitePrivacy: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        throw new Error(data.error ?? "Не удалось сохранить настройку приглашений");
      }
      onUserUpdated(data.user);
      onToast(
        next === "link"
          ? "Приглашения: только по ссылке"
          : "Приглашения: можно добавлять напрямую"
      );
    } catch (err) {
      setInvitePrivacy(prev);
      setError(err instanceof Error ? err.message : "Ошибка сети");
    } finally {
      setSavingInvitePrivacy(false);
    }
  }

  async function handleUnblock(userId: string, username: string) {
    const res = await apiFetch(`/api/blocks/${encodeURIComponent(userId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setBlockedList((prev) => prev.filter((b) => b.userId !== userId));
      onBlocksUpdated();
      onToast(`@${username} разблокирован`);
    }
  }

  async function handleTogglePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setError(null);
    try {
      if (pushEnabled) {
        await unsubscribeFromWebPush();
        setPushEnabled(false);
        onToast("Push-уведомления отключены");
      } else {
        const res = await subscribeToWebPush();
        if (!res.ok) {
          setError(res.error ?? "Не удалось включить уведомления");
        } else {
          setPushEnabled(true);
          onToast("Фоновые Push-уведомления включены!");
        }
      }
    } finally {
      setPushBusy(false);
    }
  }

  async function handleSendTestPush() {
    setPushBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/push/test", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Не удалось отправить тест");
      } else {
        onToast("Тестовое Push-уведомление отправлено!");
      }
    } finally {
      setPushBusy(false);
    }
  }

  async function handleInstallPwa() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setStandalone(true);
        onToast("Приложение установлено на устройство!");
      }
      onClearInstallPrompt();
    } catch {
      // ignore
    }
  }

  async function handleManualSync() {
    if (syncingLegacy) return;
    setSyncingLegacy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/auth/sync-legacy", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Не удалось синхронизировать");
        return;
      }
      const imported = Number(data?.stats?.messagesImported ?? 0);
      await onLegacySynced(
        imported > 0
          ? `Синхронизировано: +${imported} сообщений`
          : "Чаты и каналы актуальны"
      );
    } catch {
      setError("Ошибка сети при синхронизации");
    } finally {
      setSyncingLegacy(false);
    }
  }

  const tabs: Array<{ id: ProfileTab; label: string; icon: typeof User }> = [
    { id: "profile", label: "Профиль", icon: User },
    { id: "theme", label: "Стиль", icon: Palette },
    { id: "pwa", label: "PWA", icon: BellRing },
    { id: "calls", label: "Приватность", icon: Ban },
    { id: "premium", label: "Premium", icon: Sparkles },
    { id: "security", label: "Код", icon: KeyRound },
  ];

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-xl rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 sm:px-6 py-4 border-b border-white/[0.09] flex items-center justify-between">
            <div className="min-w-0">
              <h3 className="mc-font-display text-base font-semibold text-white">
                Настройки
              </h3>
              <p className="text-[11px] font-mono text-white/45 mt-0.5 flex items-center gap-1.5">
                <StyledName
                  text={user.displayName}
                  font={user.nameFont}
                  color={user.nameColor}
                  isPremium={user.isPremium}
                  className="text-white/85"
                />
                <span>· @{user.username}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 sm:p-6 max-h-[82vh] overflow-y-auto mc-scroll">
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-black/45 border border-white/[0.08] mb-5 overflow-x-auto mc-format-scroll">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id);
                      setError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      active
                        ? "bg-[#C8FF00] text-[#0A0C0F] shadow-[0_4px_14px_rgba(200,255,0,0.3)]"
                        : "text-white/55 hover:text-white"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {tab === "pwa" ? (
              <div className="space-y-4">
                {/* Push notifications toggle card */}
                <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.03] border border-white/[0.1] space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                          pushEnabled
                            ? "bg-[#C8FF00]/18 text-[#C8FF00]"
                            : "bg-white/[0.07] text-white/60"
                        }`}
                      >
                        <BellRing className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">
                          Фоновые Push-уведомления
                        </div>
                        <div className="text-[11px] text-white/45 mt-0.5">
                          {pushEnabled
                            ? "Активны (сообщения и звонки с вибрацией)"
                            : pushSupported
                              ? "Выключены на этом устройстве"
                              : "Установите PWA для включения"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Фоновые Push-уведомления"
                      aria-checked={pushEnabled}
                      disabled={pushBusy || !pushSupported}
                      onClick={() => void handleTogglePush()}
                      className={`relative h-7 w-12 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                        pushEnabled ? "bg-[#C8FF00]" : "bg-white/20"
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-5 h-5 rounded-full shadow-md transition-transform ${
                          pushEnabled
                            ? "left-1 translate-x-5 bg-[#0A0C0F]"
                            : "left-1 translate-x-0 bg-white"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                        standalone
                          ? "bg-[#22E58B]/15 border-[#22E58B]/35 text-[#22E58B]"
                          : "bg-white/[0.05] border-white/10 text-white/55"
                      }`}
                    >
                      {standalone ? "✓ Открыто как PWA" : "Открыто в браузере"}
                    </span>
                    {pushEnabled && (
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={() => void handleSendTestPush()}
                        className="px-3 py-1 rounded-full bg-[#C8FF00]/15 hover:bg-[#C8FF00]/25 border border-[#C8FF00]/40 text-[11px] font-semibold text-[#C8FF00] cursor-pointer"
                      >
                        Отправить тестовый Push
                      </button>
                    )}
                    {installPrompt && !standalone && (
                      <button
                        type="button"
                        onClick={() => void handleInstallPwa()}
                        className="px-3.5 py-1.5 rounded-full mc-neon-lime-btn text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Установить на экран
                      </button>
                    )}
                  </div>
                </div>

                {error && (
                  <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/12 border border-[#FF4D5E]/30 rounded-xl px-3.5 py-2.5">
                    {error}
                  </div>
                )}

                {/* Step-by-step PWA installation guide */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white/85">
                    <Smartphone className="w-4 h-4 text-[#C8FF00]" />
                    <span>Как добавить приложение на главный экран (PWA)</span>
                  </div>

                  {/* iOS Safari */}
                  <div className="p-4 rounded-2xl bg-black/35 border border-white/[0.09] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        iPhone / iPad (через Safari)
                      </span>
                      <span className="text-[10px] font-mono text-[#38BDF8] bg-[#38BDF8]/12 px-2 py-0.5 rounded-full">
                        iOS 16.4+
                      </span>
                    </div>
                    <ol className="space-y-2 text-xs text-white/70 leading-relaxed">
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#C8FF00]/20 text-[#C8FF00] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          1
                        </span>
                        <span>
                          Откройте сайт именно в браузере <strong className="text-white">Safari</strong> (не во встроенном браузере Telegram).
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#C8FF00]/20 text-[#C8FF00] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          2
                        </span>
                        <span className="inline-flex items-center flex-wrap gap-1">
                          Нажмите кнопку <strong className="text-white">«Поделиться»</strong>
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/10 text-white">
                            <Share className="w-3 h-3" />
                          </span>
                          на нижней панели Safari.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#C8FF00]/20 text-[#C8FF00] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          3
                        </span>
                        <span>
                          Пролистайте вниз и выберите <strong className="text-white">«На экран „Домой“»</strong> (Add to Home Screen) → <strong className="text-white">«Добавить»</strong>.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#C8FF00]/20 text-[#C8FF00] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          4
                        </span>
                        <span>
                          Запустите иконку <strong className="text-white">MadCompany</strong> с домашнего экрана и включите переключатель <strong className="text-[#C8FF00]">«Фоновые Push-уведомления»</strong> выше.
                        </span>
                      </li>
                    </ol>
                  </div>

                  {/* Android Chrome */}
                  <div className="p-4 rounded-2xl bg-black/35 border border-white/[0.09] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        Android (через Google Chrome)
                      </span>
                      <span className="text-[10px] font-mono text-[#22E58B] bg-[#22E58B]/12 px-2 py-0.5 rounded-full">
                        Chrome
                      </span>
                    </div>
                    <ol className="space-y-2 text-xs text-white/70 leading-relaxed">
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#22E58B]/20 text-[#22E58B] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          1
                        </span>
                        <span>
                          Откройте сайт в <strong className="text-white">Google Chrome</strong> и нажмите меню <strong className="text-white">⋮</strong> в правом верхнем углу.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#22E58B]/20 text-[#22E58B] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          2
                        </span>
                        <span>
                          Выберите <strong className="text-white">«Установить приложение»</strong> или <strong className="text-white">«Добавить на главный экран»</strong>.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-[#22E58B]/20 text-[#22E58B] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          3
                        </span>
                        <span>
                          Подтвердите установку, откройте PWA и включите <strong className="text-[#C8FF00]">Push-уведомления</strong> — сообщения и звонки будут приходить с вибрацией даже при закрытом приложении.
                        </span>
                      </li>
                    </ol>
                  </div>
                </div>
              </div>
            ) : tab === "theme" ? (
              <div className="space-y-4">
                <div>
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white/85">
                      Шрифт сообщений и интерфейса
                    </span>
                    <span className="text-[10px] text-white/40">Liquid Glass UI</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {FONT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onFontStyleChange(opt.id)}
                        aria-pressed={fontStyle === opt.id}
                        className={`rounded-2xl border p-2.5 text-left transition-all cursor-pointer ${
                          fontStyle === opt.id
                            ? "border-[#C8FF00] bg-[#C8FF00]/12 shadow-[0_0_18px_rgba(200,255,0,0.14)]"
                            : "border-white/10 bg-black/35 hover:border-white/25"
                        }`}
                      >
                        <div
                          className={`text-xl font-semibold leading-none ${opt.previewClass} ${
                            fontStyle === opt.id ? "text-[#C8FF00]" : "text-white"
                          }`}
                        >
                          Аа
                        </div>
                        <div className="text-[11px] font-medium text-white mt-2 truncate">
                          {opt.title}
                        </div>
                        <div className="text-[9px] text-white/45 mt-0.5 leading-snug">
                          {opt.hint}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-white/[0.08] pt-4">
                  <p className="text-xs text-white/60 mb-2.5">
                    Обои и атмосфера переписок:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {THEME_OPTIONS.map((th) => {
                      const active = chatTheme === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => onChatThemeChange(th.id)}
                          className={`group rounded-2xl overflow-hidden border text-left transition-all cursor-pointer ${
                            active
                              ? "border-[#C8FF00] ring-2 ring-[#C8FF00]/25"
                              : "border-white/10 hover:border-white/25"
                          }`}
                        >
                          <div
                            className={`h-24 ${th.previewClass} p-3 flex flex-col justify-between relative`}
                          >
                            <div className="self-start px-2.5 py-1 rounded-xl rounded-bl-sm mc-liquid-bubble-in text-[9px] text-white/85">
                              Привет! ✨
                            </div>
                            <div className="self-end px-2.5 py-1 rounded-xl rounded-br-sm mc-liquid-bubble-out text-[9px] font-bold text-[#0A0C0F]">
                              Огонь 🔥
                            </div>
                            {active && (
                              <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#C8FF00] text-[#0A0C0F] flex items-center justify-center shadow">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <div className="px-3.5 py-2.5 bg-[#0C1018]">
                            <div className="text-xs font-semibold text-white">{th.name}</div>
                            <div className="text-[10px] text-white/45 mt-0.5">{th.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : tab === "calls" ? (
              <div className="space-y-4">
                <div className="p-4 sm:p-5 rounded-2xl bg-black/35 border border-white/[0.09]">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                          allowCalls
                            ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                            : "bg-[#FF4D5E]/15 text-[#FF8591]"
                        }`}
                      >
                        {allowCalls ? (
                          <Phone className="w-5 h-5" />
                        ) : (
                          <PhoneOff className="w-5 h-5" />
                        )}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">
                          Входящие звонки
                        </div>
                        <div className="text-[11px] text-white/45 mt-0.5">
                          {allowCalls ? "Можно звонить вам" : "Звонки заблокированы"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Разрешить входящие звонки"
                      aria-checked={allowCalls}
                      disabled={savingCalls}
                      onClick={() => void handleToggleCalls()}
                      className={`relative h-7 w-12 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                        allowCalls ? "bg-[#C8FF00]" : "bg-white/20"
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-5 h-5 rounded-full shadow-md transition-transform ${
                          allowCalls
                            ? "left-1 translate-x-5 bg-[#0A0C0F]"
                            : "left-1 translate-x-0 bg-white"
                        }`}
                      />
                    </button>
                  </div>
                  <p className="text-xs text-white/55 mt-3 leading-relaxed">
                    {allowCalls
                      ? "Люди могут звонить вам в личном чате и группах (кроме пользователей из чёрного списка)."
                      : "Никто не сможет начать с вами личный звонок, а групповые вызовы не будут беспокоить."}
                  </p>
                </div>

                {/* Invites Privacy ("По ссылке" / "Просто") */}
                <div className="p-4 sm:p-5 rounded-2xl bg-black/35 border border-white/[0.09] space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#C8FF00]/15 text-[#C8FF00] flex items-center justify-center shrink-0">
                      <Link2 className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">
                        Приглашения в группы и каналы
                      </div>
                      <div className="text-[11px] text-white/45">
                        Защита от добавления в незнакомые чаты
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={savingInvitePrivacy}
                      onClick={() => void handleChangeInvitePrivacy("link")}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        invitePrivacy === "link"
                          ? "border-[#C8FF00] bg-[#C8FF00]/14 shadow-[0_0_18px_rgba(200,255,0,0.12)]"
                          : "border-white/10 bg-white/[0.03] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">По ссылке</span>
                        {invitePrivacy === "link" && (
                          <Check className="w-4 h-4 text-[#C8FF00] stroke-[2.8]" />
                        )}
                      </div>
                      <p className="text-[10px] text-white/55 mt-1 leading-snug">
                        Никто не добавит вас без согласия — вход только по ссылке-приглашению.
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={savingInvitePrivacy}
                      onClick={() => void handleChangeInvitePrivacy("everyone")}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        invitePrivacy === "everyone"
                          ? "border-[#C8FF00] bg-[#C8FF00]/14 shadow-[0_0_18px_rgba(200,255,0,0.12)]"
                          : "border-white/10 bg-white/[0.03] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">Просто</span>
                        {invitePrivacy === "everyone" && (
                          <Check className="w-4 h-4 text-[#C8FF00] stroke-[2.8]" />
                        )}
                      </div>
                      <p className="text-[10px] text-white/55 mt-1 leading-snug">
                        Собеседники могут добавлять вас в группы и каналы напрямую.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Blacklist */}
                <div className="p-4 sm:p-5 rounded-2xl bg-black/35 border border-white/[0.09] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Ban className="w-4 h-4 text-[#FF8591]" />
                      <span>Чёрный список ({blockedList.length})</span>
                    </div>
                  </div>
                  {loadingBlocks ? (
                    <div className="py-4 text-center text-xs text-white/45">
                      Загрузка...
                    </div>
                  ) : blockedList.length === 0 ? (
                    <p className="text-xs text-white/45">
                      Вы никого не заблокировали. Заблокировать собеседника можно в меню информации личного чата.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto mc-scroll">
                      {blockedList.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              name={b.displayName}
                              src={b.avatarUrl}
                              color={b.avatarColor}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <StyledName
                                text={b.displayName}
                                font={b.nameFont}
                                className="text-xs font-semibold text-white"
                              />
                              <div className="text-[10px] font-mono text-white/40 truncate">
                                @{b.username}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleUnblock(b.userId, b.username)}
                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-[#C8FF00] hover:text-[#0A0C0F] text-[11px] font-semibold text-white transition-colors cursor-pointer shrink-0"
                          >
                            Разблокировать
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {error && (
                  <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/12 border border-[#FF4D5E]/30 rounded-xl px-3 py-2">
                    {error}
                  </div>
                )}
              </div>
            ) : tab === "premium" ? (
              <div className="space-y-4">
                <div className="p-5 rounded-3xl bg-gradient-to-br from-[#C8FF00]/14 via-[#38BDF8]/10 to-[#8B7CFF]/14 border border-[#C8FF00]/35 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-2xl mc-neon-lime-btn flex items-center justify-center">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="mc-font-display text-sm font-semibold text-white">
                          MC Premium
                        </h4>
                        <p className="text-[11px] text-[#C8FF00] font-semibold">
                          Стоимость: 199 рублей
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        user.isPremium
                          ? "bg-[#22E58B]/20 border-[#22E58B]/45 text-[#22E58B]"
                          : "bg-white/10 border-white/15 text-white/65"
                      }`}
                    >
                      {user.isPremium ? "Активен" : "Не активен"}
                    </span>
                  </div>

                  <div className="space-y-2 pt-2 text-xs text-white/85">
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">Публикация историй (Stories):</strong> выкладывайте фото-, видео- и текстовые истории на 6–48 часов для всей сети (как в Telegram) со списком просмотров и реакциями.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">100 анимированных премиум-эмодзи (включая 20 неоновых):</strong> полная коллекция живых эмодзи и реакций для сообщений, постов каналов, комментариев и историй.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">11 премиум-шрифтов, цвет и анимация ника:</strong> Unbounded, Кибер, Oswald, Классика, Курсив, Каллиграф, Моно, SF Soft, Неон-лайм, Аврора и Золото + 12 цветов и красивая анимированная подсветка.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">До 3 реакций одновременно:</strong> ставьте сразу до трёх разных анимированных реакций на любое сообщение, пост или историю (вместо 1).
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">Анимированные и неоновые стикеры:</strong> полный доступ ко всем стикерпакам (включая <strong className="text-[#C8FF00]">«Неон PRO»</strong>) и их пересылка.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">Цветной текст сообщений и постов:</strong> окрашивайте отдельные слова или всё сообщение в 12 ярких неоновых оттенков (с контрастным тёмным пузырём).
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">Перевод голосовых в текст (Voice-to-Text):</strong> быстрая и чёткая расшифровка голосовых сообщений кнопкой <code className="text-[#C8FF00]">→A</code> с кэшированием и копированием.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-white">Значок MC Premium и приоритетная поддержка:</strong> анимированный бейдж рядом с никнеймом во всех чатах, каналах, комментариях и историях + быстрая связь с <strong className="text-white">@madcompany</strong>.
                      </span>
                    </div>
                    {!user.isPremium && (
                      <div className="mt-2 p-3 rounded-2xl bg-black/40 border border-[#C8FF00]/35 text-[11px] text-[#E8FF8A] leading-relaxed">
                        <strong>Важно:</strong> после оплаты обязательно напишите в чат бота{" "}
                        <strong>«я оплатил(а)»</strong>! Если не написать, Premium не будет приобретён.
                      </div>
                    )}
                  </div>

                  {!user.isPremium && (
                    <div className="space-y-2 pt-2">
                      <a
                        href={PREMIUM_PAYMENT_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3 rounded-2xl mc-neon-lime-btn text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4" />
                        Оплатить 199 рублей (DonationAlerts)
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          onClose();
                          await onOpenBot();
                        }}
                        className="w-full py-2.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Bot className="w-4 h-4 text-[#C8FF00]" />
                        Написать «я оплатил(а)» в MC PREMIUM
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : tab === "security" ? (
              <div className="space-y-4">
                <div className="rounded-2xl bg-black/35 border border-white/10 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#C8FF00]/12 border border-[#C8FF00]/30 text-[#C8FF00] flex items-center justify-center">
                        <Lock className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">
                          Личный код входа
                        </div>
                        <div className="text-[11px] text-white/45">
                          {inviteCodeMeta?.isLegacyMigrated
                            ? "Перенесён из предыдущей версии"
                            : "Выдан один раз при регистрации"}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap bg-[#22E58B]/15 text-[#22E58B] border border-[#22E58B]/30">
                      Активен
                    </span>
                  </div>

                  <div className="mt-4 p-4 rounded-xl bg-[#10151E] border border-dashed border-white/15 text-center">
                    <div className="font-mono text-base tracking-[0.2em] text-white/35 select-none">
                      MC – •••• – •••• – ••••
                    </div>
                    <div className="text-[11px] text-[#FF8591] mt-2 font-medium">
                      Больше никак получить этот код нельзя
                    </div>
                  </div>

                  {inviteCodeMeta && (
                    <div className="mt-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between py-1.5 border-b border-white/[0.06]">
                        <span className="text-white/45">Хэш-отпечаток</span>
                        <span className="font-mono text-white/80">
                          {inviteCodeMeta.fingerprint}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5 border-b border-white/[0.06]">
                        <span className="text-white/45">Дата выдачи</span>
                        <span className="text-white/80">
                          {formatFullDateTime(inviteCodeMeta.createdAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5">
                        <span className="text-white/45">Последний вход</span>
                        <span className="text-white/85">
                          {inviteCodeMeta.usedAt
                            ? formatFullDateTime(inviteCodeMeta.usedAt)
                            : "Текущая сессия"}
                        </span>
                      </div>
                    </div>
                  )}

                  {hasLegacyLink && (
                    <button
                      type="button"
                      disabled={syncingLegacy}
                      onClick={() => void handleManualSync()}
                      className="mt-4 w-full py-2.5 px-3.5 rounded-xl bg-[#C8FF00]/12 hover:bg-[#C8FF00]/20 border border-[#C8FF00]/35 text-xs font-medium text-[#C8FF00] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingLegacy ? "animate-spin" : ""}`}
                      />
                      {syncingLegacy
                        ? "Синхронизация чатов..."
                        : "Обновить чаты и каналы с прошлой версии"}
                    </button>
                  )}
                </div>

                <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#C8FF00] shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {user.isBotOwner
                        ? "Владелец MC: MadCompany"
                        : user.isFounder
                          ? "Первый участник MC: MadCompany"
                          : "Участник MC: MadCompany"}
                    </div>
                    <div className="text-[11px] text-white/50 mt-0.5">
                      Аккаунтов в сети: {networkMemberCount}
                    </div>
                  </div>
                </div>

                {error && (
                  <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/12 border border-[#FF4D5E]/30 rounded-xl px-3 py-2">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void onLogout(true)}
                    className="py-2.5 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#C8FF00]" />
                    Создать новый аккаунт
                  </button>
                  <button
                    type="button"
                    onClick={() => void onLogout(false)}
                    className="py-2.5 px-3.5 rounded-xl bg-[#FF4D5E]/12 hover:bg-[#FF4D5E]/20 border border-[#FF4D5E]/30 text-xs font-medium text-[#FF7A87] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Выйти из аккаунта
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="p-4 rounded-2xl bg-black/35 border border-white/[0.08] flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative shrink-0">
                    <Avatar
                      name={displayName || user.displayName}
                      src={avatarUrl}
                      color={avatarColor}
                      size="xl"
                      status={user.status}
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#C8FF00] text-[#0A0C0F] flex items-center justify-center shadow-lg hover:bg-[#D8FF42] cursor-pointer"
                      title="Выбрать фото из галереи"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleAvatarChange}
                    />
                  </div>
                  <div className="flex-1 min-w-0 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl mc-neon-lime-btn disabled:opacity-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        {uploading ? "Загрузка..." : "Выбрать фото"}
                      </button>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveAvatar()}
                          className="p-2 rounded-xl bg-white/[0.06] hover:bg-[#FF4D5E]/20 text-white/60 hover:text-[#FF7A87] cursor-pointer transition-colors"
                          title="Удалить фото"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-center sm:justify-start gap-2 mt-3">
                      <span className="text-[11px] text-white/40 mr-1">Цвет:</span>
                      {PROFILE_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setAvatarColor(c);
                            if (avatarUrl) setAvatarUrl(null);
                          }}
                          style={{ backgroundColor: c }}
                          className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                            avatarColor === c && !avatarUrl
                              ? "ring-2 ring-white scale-110"
                              : "opacity-75 hover:opacity-100"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-white/65 mb-1.5">Ник</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/75 text-sm text-white outline-none"
                  />
                </div>

                {/* Premium Nickname Fonts (12 styles) & Coloring */}
                <div className="p-3.5 rounded-2xl bg-black/35 border border-white/[0.09] space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-medium text-white/75 inline-flex items-center gap-1.5">
                      <span>Шрифт и подсветка ника</span>
                      {!user.isPremium && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-full bg-[#C8FF00]/15 text-[#C8FF00] text-[9px] font-bold">
                          <Lock className="w-2.5 h-2.5" />
                          PRO
                        </span>
                      )}
                    </label>
                    <span className="text-xs text-white/50 inline-flex items-center gap-1.5 bg-white/[0.04] px-2.5 py-1 rounded-full border border-white/[0.08]">
                      <span className="text-[10px]">Превью:</span>
                      <StyledName
                        text={displayName || "MadCompany"}
                        font={user.isPremium ? nameFont : "default"}
                        color={user.isPremium ? nameColor : null}
                        isPremium={user.isPremium}
                        className="text-white text-xs"
                      />
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {NAME_FONT_CATALOG.map((opt) => {
                      const locked = opt.premium && !user.isPremium;
                      const active = nameFont === opt.id;
                      const sampleCls = getNameFontClass(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (locked) {
                              onToast("Премиум-шрифты ника доступны только с MC Premium");
                              setTab("premium");
                              return;
                            }
                            setNameFont(opt.id);
                            if (opt.id === "aurora" || opt.id === "gold") {
                              setNameColor(null);
                            }
                          }}
                          className={`relative py-2 px-2 rounded-xl border text-center transition-all cursor-pointer ${
                            active && !locked
                              ? "border-[#C8FF00] bg-[#C8FF00]/15"
                              : locked
                                ? "border-white/[0.07] bg-black/25 opacity-70 hover:opacity-100 hover:border-[#C8FF00]/40"
                                : "border-white/10 bg-black/30 hover:border-white/25"
                          }`}
                        >
                          <span
                            className={`block text-[11px] truncate text-white ${sampleCls}`}
                          >
                            {opt.label}
                          </span>
                          {locked && (
                            <Lock className="w-2.5 h-2.5 text-[#C8FF00] absolute top-1 right-1" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Premium Nickname Color Picker */}
                  <div className="pt-2 border-t border-white/[0.07]">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] text-white/60 inline-flex items-center gap-1">
                        <span>Цвет никнейма</span>
                        {!user.isPremium && <Lock className="w-2.5 h-2.5 text-[#C8FF00]" />}
                      </span>
                      {user.isPremium && nameColor && (
                        <button
                          type="button"
                          onClick={() => setNameColor(null)}
                          className="text-[10px] text-white/50 hover:text-[#C8FF00] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          Сбросить
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {PREMIUM_TEXT_COLORS.map((c) => {
                        const selected =
                          user.isPremium &&
                          nameColor?.toUpperCase() === c.hex.toUpperCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            title={user.isPremium ? c.name : `${c.name} — только MC Premium`}
                            onClick={() => {
                              if (!user.isPremium) {
                                onToast("Цвет никнейма доступен только с MC Premium");
                                setTab("premium");
                                return;
                              }
                              if (nameFont === "aurora" || nameFont === "gold") {
                                setNameFont("unbounded");
                              }
                              setNameColor(c.hex);
                            }}
                            style={{
                              backgroundColor: c.hex,
                              boxShadow: selected ? `0 0 12px ${c.hex}` : undefined,
                            }}
                            className={`w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110 ${
                              selected
                                ? "ring-2 ring-white scale-110"
                                : !user.isPremium
                                  ? "opacity-45 hover:opacity-80"
                                  : "opacity-85 hover:opacity-100"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs text-white/65">Эмодзи рядом с ником</label>
                    {statusEmoji && (
                      <button
                        type="button"
                        onClick={() => setStatusEmoji(null)}
                        className="text-[11px] text-white/40 hover:text-white cursor-pointer"
                      >
                        Убрать
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-black/35 border border-white/[0.08]">
                    {STATUS_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() =>
                          setStatusEmoji((prev) => (prev === em ? null : em))
                        }
                        className={`w-8 h-8 rounded-lg text-base flex items-center justify-center transition-all cursor-pointer ${
                          statusEmoji === em
                            ? "bg-[#C8FF00]/25 ring-1 ring-[#C8FF00] scale-110"
                            : "hover:bg-white/10"
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-white/65 mb-1.5">
                    Подпись / роль
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.09] focus:border-[#C8FF00]/70 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-white/65 mb-1.5">О себе</label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Пару слов о себе..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.09] focus:border-[#C8FF00]/70 text-sm text-white placeholder:text-white/25 outline-none resize-none"
                  />
                </div>

                {error && (
                  <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/12 border border-[#FF4D5E]/30 rounded-xl px-3 py-2">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3 rounded-2xl mc-neon-lime-btn text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  {savedFlag ? (
                    <>
                      <Check className="w-4 h-4" />
                      Профиль сохранён
                    </>
                  ) : saving ? (
                    "Сохранение..."
                  ) : (
                    "Сохранить изменения"
                  )}
                </button>
              </form>
            )}

            <div className="mt-5 pt-4 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  onClose();
                  await onOpenBot();
                }}
                className="p-2.5 rounded-2xl bg-white/[0.03] hover:bg-[#C8FF00]/10 border border-white/[0.08] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer group"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#C8FF00]/15 text-[#C8FF00] flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-white group-hover:text-[#C8FF00]">
                      MC PREMIUM
                    </span>
                    <span className="block text-[10px] font-mono text-white/45">
                      Оплата · 199 рублей
                    </span>
                  </span>
                </span>
                <span className="text-xs text-white/40 group-hover:text-[#C8FF00]">→</span>
              </button>

              <a
                href="https://t.me/deepnoname_323"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 rounded-2xl bg-white/[0.03] hover:bg-[#38BDF8]/10 border border-white/[0.08] flex items-center justify-between gap-2 transition-colors group"
                title="Написать в поддержку MC: MadCompany"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#38BDF8]/15 text-[#38BDF8] flex items-center justify-center shrink-0">
                    <Send className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-white group-hover:text-[#38BDF8]">
                      Telegram
                    </span>
                    <span className="block text-[10px] font-mono text-white/45">
                      @deepnoname_323
                    </span>
                  </span>
                </span>
                <span className="text-xs text-white/40 group-hover:text-[#38BDF8]">↗</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
