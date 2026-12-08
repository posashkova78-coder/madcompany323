"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Ban,
  Bot,
  Check,
  CheckCircle2,
  Crown,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Avatar } from "@/components/BrandAndAvatar";
import { AnimatedEmoji, ModalPortal, StyledName } from "@/components/StyledText";
import {
  apiFetch,
  formatChatDate,
  formatTime,
  withSessionUrl,
} from "@/lib/client-utils";
import { stripFormattingTags } from "@/lib/text-format";
import type { BotLogDTO, BotThreadDTO, PublicUser } from "@/lib/types";

function GrantPremiumModal({
  onClose,
  onUserUpdated,
  onToast,
}: {
  onClose: () => void;
  onUserUpdated: (updated: PublicUser) => void;
  onToast: (msg: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [usersList, setUsersList] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAllUsers = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const res = await apiFetch(`/api/admin/users${qs}`);
      if (res.ok) {
        const data = await res.json();
        setUsersList(data.users ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadAllUsers(query), 150);
    return () => window.clearTimeout(timer);
  }, [loadAllUsers, query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function togglePremium(target: PublicUser) {
    if (busyId || target.username.toLowerCase() === "madcompany") return;
    const next = !target.isPremium;
    setBusyId(target.id);
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPremium: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user) {
        onToast(data?.error ?? "Не удалось обновить статус");
        return;
      }
      setUsersList((prev) =>
        prev.map((u) => (u.id === target.id ? data.user : u))
      );
      onUserUpdated(data.user);
      onToast(
        next
          ? `MC Premium выдан @${target.username} — уведомление отправлено!`
          : `MC Premium снят у @${target.username}`
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[75] bg-black/82 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in flex flex-col max-h-[85vh]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-white/[0.09] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl mc-neon-lime-btn flex items-center justify-center">
                <Crown className="w-4 h-4" />
              </div>
              <div>
                <h3 className="mc-font-display text-sm font-semibold text-white">
                  Выдать MC Premium
                </h3>
                <p className="text-[11px] text-white/45">
                  Все пользователи сети · {usersList.length}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 border-b border-white/[0.07] shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск по @юзернейму или нику..."
                className="w-full pl-10 pr-8 py-2.5 rounded-2xl bg-[#121822] border border-white/[0.1] focus:border-[#C8FF00]/70 text-xs text-white placeholder:text-white/35 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="p-3 overflow-y-auto mc-scroll flex-1 space-y-1.5">
            {loading ? (
              <div className="py-10 text-center text-xs text-white/45">
                Загрузка пользователей...
              </div>
            ) : usersList.length === 0 ? (
              <div className="py-10 text-center text-xs text-white/45">
                Пользователи не найдены
              </div>
            ) : (
              usersList.map((u) => {
                const isSelfOwner = u.username.toLowerCase() === "madcompany";
                const isBusy = busyId === u.id;
                return (
                  <div
                    key={u.id}
                    className={`flex items-center justify-between gap-2.5 p-2.5 rounded-2xl border transition-colors ${
                      u.isPremium
                        ? "bg-[#C8FF00]/[0.06] border-[#C8FF00]/25"
                        : "bg-white/[0.03] border-white/[0.07]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={u.displayName}
                        src={u.avatarUrl}
                        color={u.avatarColor}
                        size="sm"
                        status={u.status}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          <StyledName
                            text={u.displayName}
                            font={u.nameFont}
                            color={u.nameColor}
                            isPremium={u.isPremium}
                          />
                        </div>
                        <div className="text-[10px] font-mono text-white/45 truncate">
                          @{u.username}
                          {u.isPremium ? " · Premium активен" : ""}
                        </div>
                      </div>
                    </div>

                    {isSelfOwner ? (
                      <span className="px-2.5 py-1 rounded-xl bg-[#C8FF00]/15 text-[#C8FF00] text-[10px] font-bold shrink-0">
                        Владелец
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void togglePremium(u)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-all disabled:opacity-50 ${
                          u.isPremium
                            ? "bg-white/[0.08] hover:bg-[#FF4D5E]/20 text-[#C8FF00] hover:text-[#FF8591] border border-white/15"
                            : "mc-neon-lime-btn"
                        }`}
                      >
                        {isBusy ? (
                          <span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                        ) : u.isPremium ? (
                          <>
                            <Check className="w-3 h-3" />
                            Снять
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3" />
                            Выдать
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export function BotAdminPanel({
  currentUser,
  initialThreadId = null,
  onUnreadChange,
  onToast,
}: {
  currentUser: PublicUser;
  initialThreadId?: string | null;
  onUnreadChange?: (count: number) => void;
  onToast: (msg: string) => void;
}) {
  const isVerifiedOwner =
    currentUser.isBotOwner === true &&
    !currentUser.isBot &&
    currentUser.username.toLowerCase() === "madcompany";

  const [threads, setThreads] = useState<BotThreadDTO[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [search, setSearch] = useState("");
  const [activeConvId, setActiveConvId] = useState<string | null>(initialThreadId);
  const [threadUser, setThreadUser] = useState<PublicUser | null>(null);
  const [logs, setLogs] = useState<BotLogDTO[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [busyUserAction, setBusyUserAction] = useState(false);
  const [showGrantPremium, setShowGrantPremium] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = useCallback(async () => {
    if (!isVerifiedOwner) return;
    const res = await apiFetch("/api/admin/bot/threads");
    if (!res.ok) {
      setLoadingThreads(false);
      return;
    }
    const data = await res.json();
    const list: BotThreadDTO[] = data.threads ?? [];
    setThreads(list);
    onUnreadChange?.(Number(data.totalUnread ?? 0));
    setLoadingThreads(false);
  }, [isVerifiedOwner, onUnreadChange]);

  const loadThreadDetail = useCallback(
    async (convId: string, initial = false) => {
      if (!isVerifiedOwner) return;
      if (initial) setLoadingLogs(true);
      try {
        const res = await apiFetch(
          `/api/admin/bot/threads/${encodeURIComponent(convId)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        setThreadUser(data.user ?? null);
        setLogs(data.logs ?? []);
        if (initial) {
          window.requestAnimationFrame(() => {
            endRef.current?.scrollIntoView({ behavior: "auto" });
          });
          void loadThreads();
        }
      } finally {
        if (initial) setLoadingLogs(false);
      }
    },
    [isVerifiedOwner, loadThreads]
  );

  useEffect(() => {
    if (!isVerifiedOwner) return;
    const t = window.setTimeout(() => void loadThreads(), 0);
    const interval = window.setInterval(() => {
      if (!document.hidden) void loadThreads();
    }, 3500);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(interval);
    };
  }, [isVerifiedOwner, loadThreads]);

  useEffect(() => {
    if (!isVerifiedOwner || !activeConvId) return;
    const t = window.setTimeout(() => void loadThreadDetail(activeConvId, true), 0);
    const interval = window.setInterval(() => {
      if (!document.hidden) void loadThreadDetail(activeConvId, false);
    }, 3000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(interval);
    };
  }, [activeConvId, isVerifiedOwner, loadThreadDetail]);

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConvId || !replyText.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch(
        `/api/admin/bot/threads/${encodeURIComponent(activeConvId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: replyText.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(data.error ?? "Не удалось отправить ответ");
        return;
      }
      setReplyText("");
      await loadThreadDetail(activeConvId, false);
      await loadThreads();
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    } finally {
      setSending(false);
    }
  }

  async function toggleUserFlag(
    target: PublicUser,
    patch: { isPremium?: boolean; isBlockedFromBot?: boolean }
  ) {
    if (busyUserAction) return;
    setBusyUserAction(true);
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        setThreadUser(data.user);
        setThreads((prev) =>
          prev.map((th) =>
            th.user.id === target.id ? { ...th, user: data.user } : th
          )
        );
        if (typeof patch.isPremium === "boolean") {
          onToast(
            patch.isPremium
              ? `MC Premium выдан для @${target.username}`
              : `MC Premium снят у @${target.username}`
          );
        } else if (typeof patch.isBlockedFromBot === "boolean") {
          onToast(
            patch.isBlockedFromBot
              ? `@${target.username} заблокирован в боте`
              : `@${target.username} разблокирован в боте`
          );
        }
      }
    } finally {
      setBusyUserAction(false);
    }
  }

  async function clearThread(convId: string) {
    const res = await apiFetch(`/api/admin/bot/threads/${encodeURIComponent(convId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setActiveConvId(null);
      setLogs([]);
      setThreadUser(null);
      await loadThreads();
      onToast("Диалог удалён из журнала бота");
    }
  }

  const filtered = threads.filter((th) => {
    const q = search.trim().replace(/^@+/, "").toLowerCase();
    if (!q) return true;
    return (
      stripFormattingTags(th.user.displayName).toLowerCase().includes(q) ||
      th.user.username.toLowerCase().includes(q) ||
      stripFormattingTags(th.lastLog?.content ?? "").toLowerCase().includes(q)
    );
  });

  if (!isVerifiedOwner) return null;

  return (
    <div className="flex-1 min-w-0 min-h-0 flex mc-theme-obsidian">
      {/* Threads List */}
      <div
        className={`${
          activeConvId ? "hidden lg:flex" : "flex"
        } w-full lg:w-[328px] flex-col border-r border-white/[0.09] mc-liquid-sidebar min-h-0`}
      >
        <div className="p-4 border-b border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#C8FF00]/18 border border-[#C8FF00]/40 text-[#C8FF00] flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="mc-font-display text-sm font-semibold text-white truncate">
                  Контроль бота
                </h2>
                <p className="text-[11px] text-white/45 font-mono truncate">
                  @madcompany · {threads.length} диалог.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadThreads()}
              className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/70 flex items-center justify-center cursor-pointer shrink-0"
              title="Обновить"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowGrantPremium(true)}
            className="w-full py-2.5 px-3.5 rounded-2xl mc-neon-lime-btn text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.985]"
          >
            <Crown className="w-4 h-4" />
            <span>Выдать премиум</span>
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск диалогов по @юзу..."
              className="w-full pl-8 pr-3 py-2 rounded-xl mc-liquid-pill focus:border-[#C8FF00]/65 text-xs text-white placeholder:text-white/35 outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto mc-scroll p-2 space-y-1">
          {loadingThreads ? (
            <div className="py-10 text-center text-xs text-white/45">Загрузка...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Bot className="w-8 h-8 text-white/20 mx-auto" />
              <p className="text-xs text-white/50">
                Заявок на оплату через MC PREMIUM пока нет
              </p>
              <p className="text-[11px] text-white/35">
                Нажмите «Выдать премиум» выше, чтобы открыть список всех пользователей сети.
              </p>
            </div>
          ) : (
            filtered.map((th) => {
              const selected = th.conversationId === activeConvId;
              return (
                <button
                  key={th.conversationId}
                  type="button"
                  onClick={() => setActiveConvId(th.conversationId)}
                  className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-all cursor-pointer ${
                    selected
                      ? "mc-liquid-row-active"
                      : "hover:bg-white/[0.05] border border-transparent"
                  }`}
                >
                  <Avatar
                    name={th.user.displayName}
                    src={th.user.avatarUrl}
                    color={th.user.avatarColor}
                    size="md"
                    status={th.user.status}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <StyledName
                        text={th.user.displayName}
                        font={th.user.nameFont}
                        color={th.user.nameColor}
                        isPremium={th.user.isPremium}
                        className="text-xs font-semibold text-white"
                      />
                      <span className="text-[10px] font-mono text-white/40 shrink-0">
                        {formatChatDate(th.updatedAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-[11px] text-white/50 truncate">
                        {th.user.isBlockedFromBot ? "🚫 " : ""}
                        {th.lastLog
                          ? stripFormattingTags(th.lastLog.content, true)
                          : "Диалог"}
                      </span>
                      {th.unreadCount > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#C8FF00] text-[#0A0C0F] text-[10px] font-bold flex items-center justify-center shrink-0">
                          {th.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Active Thread View */}
      <div
        className={`${
          activeConvId ? "flex" : "hidden lg:flex"
        } flex-1 min-w-0 min-h-0 flex-col`}
      >
        {activeConvId && threadUser ? (
          <>
            <div className="px-4 py-3 mc-liquid-surface border-b border-white/[0.08] flex items-center justify-between gap-2 flex-wrap shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveConvId(null)}
                  className="lg:hidden w-8 h-8 rounded-xl hover:bg-white/10 text-white/75 flex items-center justify-center cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <Avatar
                  name={threadUser.displayName}
                  src={threadUser.avatarUrl}
                  color={threadUser.avatarColor}
                  size="sm"
                  status={threadUser.status}
                />
                <div className="min-w-0">
                  <StyledName
                    text={threadUser.displayName}
                    font={threadUser.nameFont}
                    color={threadUser.nameColor}
                    isPremium={threadUser.isPremium}
                    className="text-sm font-semibold text-white"
                  />
                  <div className="text-[11px] font-mono text-white/45 truncate">
                    @{threadUser.username}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={busyUserAction}
                  onClick={() =>
                    void toggleUserFlag(threadUser, { isPremium: !threadUser.isPremium })
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                    threadUser.isPremium
                      ? "bg-[#C8FF00]/20 border-[#C8FF00]/50 text-[#C8FF00]"
                      : "mc-neon-lime-btn border-transparent"
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  {threadUser.isPremium ? "Premium ✓" : "Выдать Premium"}
                </button>

                <button
                  type="button"
                  disabled={busyUserAction}
                  onClick={() =>
                    void toggleUserFlag(threadUser, {
                      isBlockedFromBot: !threadUser.isBlockedFromBot,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                    threadUser.isBlockedFromBot
                      ? "bg-[#22E58B]/15 border-[#22E58B]/40 text-[#22E58B]"
                      : "bg-[#FF4D5E]/12 border-[#FF4D5E]/35 text-[#FF8591]"
                  }`}
                >
                  {threadUser.isBlockedFromBot ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      Разблок.
                    </>
                  ) : (
                    <>
                      <Ban className="w-3 h-3" />
                      Блок в боте
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void clearThread(activeConvId)}
                  title="Очистить журнал диалога"
                  className="w-8 h-8 rounded-xl bg-white/[0.05] hover:bg-[#FF4D5E]/20 text-white/55 hover:text-[#FF8591] flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto mc-scroll p-4 space-y-2.5">
              {loadingLogs ? (
                <div className="py-12 text-center text-xs text-white/45">Загрузка...</div>
              ) : (
                logs.map((log) => {
                  const isUserIn = log.direction === "in" || log.direction === "reaction";
                  const isOwnerReply = log.direction === "owner_reply";
                  const imgSrc =
                    log.kind === "image" && log.attachmentUrl
                      ? withSessionUrl(log.attachmentUrl)
                      : null;
                  return (
                    <div
                      key={log.id}
                      className={`flex ${isUserIn ? "justify-start" : "justify-end"}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          isOwnerReply
                            ? "mc-liquid-bubble-out text-[#0A0C0F]"
                            : isUserIn
                              ? "mc-liquid-bubble-in text-white"
                              : "bg-white/[0.05] border border-white/[0.08] text-white/65"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 mb-1 text-[10px] font-mono opacity-70">
                          <span>
                            {log.direction === "reaction"
                              ? "Анимированная реакция"
                              : isUserIn
                                ? `@${threadUser.username}`
                                : isOwnerReply
                                  ? "Ответ от @madcompany"
                                  : "Автоответ MC PREMIUM"}
                          </span>
                          <span>{formatTime(log.createdAt)}</span>
                        </div>
                        {imgSrc && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={imgSrc}
                            alt="Вложение"
                            className="rounded-xl max-h-52 object-contain mb-2"
                          />
                        )}
                        <p className="whitespace-pre-wrap break-words">
                          {stripFormattingTags(log.content)}
                        </p>
                        {log.detectedReactions.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {log.detectedReactions.map((em, idx) => (
                              <span
                                key={`${em}-${idx}`}
                                className="px-1.5 py-0.5 rounded-full bg-black/30 text-sm inline-flex items-center"
                              >
                                <AnimatedEmoji emoji={em} />
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={handleSendReply}
              className="p-3 border-t border-white/[0.08] mc-liquid-surface flex items-center gap-2 shrink-0 mc-safe-bottom"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Ответить @${threadUser.username} от имени бота...`}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/70 text-sm text-white placeholder:text-white/30 outline-none"
              />
              <button
                type="submit"
                disabled={sending || !replyText.trim()}
                className="px-4 py-2.5 rounded-xl mc-neon-lime-btn disabled:opacity-45 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Ответить</span>
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
            <div className="max-w-sm rounded-3xl mc-liquid-modal p-7 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#C8FF00]/18 text-[#C8FF00] flex items-center justify-center mx-auto">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="mc-font-display text-sm font-semibold text-white">
                Панель контроля @madcompany
              </h3>
              <p className="text-xs text-white/50 leading-relaxed">
                Выберите диалог слева, чтобы просмотреть оплаты в боте MC PREMIUM, или
                выдайте MC Premium любому пользователю сети.
              </p>
              <button
                type="button"
                onClick={() => setShowGrantPremium(true)}
                className="w-full py-2.5 px-4 rounded-2xl mc-neon-lime-btn text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                Выдать премиум
              </button>
            </div>
          </div>
        )}
      </div>

      {showGrantPremium && (
        <GrantPremiumModal
          onClose={() => setShowGrantPremium(false)}
          onUserUpdated={(updated) => {
            if (threadUser?.id === updated.id) setThreadUser(updated);
            setThreads((prev) =>
              prev.map((th) =>
                th.user.id === updated.id ? { ...th, user: updated } : th
              )
            );
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
}
