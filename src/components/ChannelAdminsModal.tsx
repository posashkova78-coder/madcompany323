"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Crown,
  Search,
  Shield,
  ShieldOff,
  UserPlus,
  X,
} from "lucide-react";
import { Avatar } from "@/components/BrandAndAvatar";
import { ModalPortal, StyledName } from "@/components/StyledText";
import { apiFetch } from "@/lib/client-utils";
import { stripFormattingTags } from "@/lib/text-format";
import type { ConversationDTO, PublicUser } from "@/lib/types";

export function ChannelAdminsModal({
  conversation,
  currentUser,
  onClose,
  onUpdated,
  onToast,
}: {
  conversation: ConversationDTO;
  currentUser: PublicUser;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const isOwner = conversation.myRole === "owner";
  const [search, setSearch] = useState("");
  const [usernameInput, setUsernameInput] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const admins = useMemo(
    () =>
      conversation.members
        .filter((m) => m.role === "owner" || m.role === "admin")
        .sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : 0)),
    [conversation.members]
  );

  const subscribers = useMemo(() => {
    const q = search.trim().replace(/^@+/, "").toLowerCase();
    return conversation.members.filter((m) => {
      if (m.role !== "member" || m.isBot) return false;
      if (!q) return true;
      return (
        m.username.toLowerCase().includes(q) ||
        stripFormattingTags(m.displayName).toLowerCase().includes(q)
      );
    });
  }, [conversation.members, search]);

  async function changeRole(userId: string, role: "admin" | "member", username: string) {
    if (!isOwner || busyId) return;
    setBusyId(userId);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/conversations/${encodeURIComponent(conversation.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ setMemberRole: { userId, role } }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Не удалось изменить роль");
        return;
      }
      await onUpdated();
      onToast(
        role === "admin"
          ? `@${username} назначен администратором канала`
          : `У @${username} сняты права администратора`
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddByUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || busyId) return;
    const uname = usernameInput.trim().replace(/^@+/, "").toLowerCase();
    if (uname.length < 3) {
      setError("Введите @юзернейм пользователя (от 3 символов)");
      return;
    }
    setBusyId("__by_username__");
    setError(null);
    try {
      const res = await apiFetch(
        `/api/conversations/${encodeURIComponent(conversation.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ setMemberRole: { username: uname, role: "admin" } }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Не удалось назначить администратора");
        return;
      }
      setUsernameInput("");
      await onUpdated();
      onToast(`@${uname} назначен администратором канала!`);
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
          className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in flex flex-col max-h-[86vh]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-white/[0.09] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#C8FF00]/18 border border-[#C8FF00]/40 text-[#C8FF00] flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="mc-font-display text-sm font-semibold text-white truncate">
                  Администраторы ({admins.length})
                </h3>
                <p className="text-[11px] text-white/45 truncate">
                  {stripFormattingTags(conversation.title)}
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

          <div className="p-5 overflow-y-auto mc-scroll flex-1 space-y-4">
            <div className="p-3 rounded-2xl bg-[#C8FF00]/[0.06] border border-[#C8FF00]/22 text-[11px] text-white/75 leading-relaxed flex items-start gap-2">
              <Check className="w-4 h-4 text-[#C8FF00] shrink-0 mt-0.5" />
              <span>
                Администраторы канала могут <strong className="text-white">публиковать посты</strong>,
                редактировать и удалять любые публикации, ставить посты на таймер,
                запускать розыгрыши и модерировать комментарии.
              </span>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#FF4D5E]/12 border border-[#FF4D5E]/35 text-xs text-[#FF9AA4]">
                {error}
              </div>
            )}

            {/* Current Admins */}
            <div className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                Текущие администраторы
              </div>
              <div className="space-y-1.5">
                {admins.map((m) => {
                  const isSelf = m.userId === currentUser.id;
                  return (
                    <div
                      key={m.userId}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.08]"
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
                          <div className="text-xs font-semibold text-white truncate flex items-center gap-1">
                            <StyledName
                              text={m.displayName}
                              font={m.nameFont}
                              color={m.nameColor}
                              isPremium={m.isPremium}
                            />
                            {isSelf && <span className="text-white/40">(вы)</span>}
                          </div>
                          <div className="text-[10px] font-mono text-white/45 truncate">
                            @{m.username}
                          </div>
                        </div>
                      </div>

                      {m.role === "owner" ? (
                        <span className="px-2.5 py-1 rounded-xl bg-[#C8FF00]/16 text-[#C8FF00] text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                          <Crown className="w-3 h-3" />
                          Владелец
                        </span>
                      ) : isOwner ? (
                        <button
                          type="button"
                          disabled={busyId === m.userId}
                          onClick={() => void changeRole(m.userId, "member", m.username)}
                          className="px-2.5 py-1.5 rounded-xl bg-[#FF4D5E]/14 hover:bg-[#FF4D5E]/25 text-[#FF8591] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <ShieldOff className="w-3 h-3" />
                          Снять
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded-xl bg-white/10 text-white/75 text-[10px] font-medium shrink-0">
                          Админ
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Add Administrator controls (owner only) */}
            {isOwner && (
              <div className="pt-3 border-t border-white/[0.08] space-y-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#C8FF00]">
                  Добавить администратора
                </div>

                {/* Add directly by @username */}
                <form onSubmit={handleAddByUsername} className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#C8FF00] text-xs font-mono">
                      @
                    </span>
                    <input
                      type="text"
                      value={usernameInput}
                      onChange={(e) =>
                        setUsernameInput(
                          e.target.value.replace(/^@+/, "").replace(/[^a-zA-Z0-9_]/g, "")
                        )
                      }
                      placeholder="юзернейм..."
                      className="w-full pl-7 pr-3 py-2 rounded-xl bg-[#121824] border border-white/[0.1] focus:border-[#C8FF00]/70 text-xs font-mono text-white placeholder:text-white/30 outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyId !== null || usernameInput.trim().length < 3}
                    className="px-3.5 py-2 rounded-xl mc-neon-lime-btn disabled:opacity-45 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Назначить
                  </button>
                </form>

                {/* Or pick from channel subscribers */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Поиск среди подписчиков канала..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] focus:border-[#C8FF00]/60 text-xs text-white placeholder:text-white/35 outline-none"
                    />
                  </div>

                  <div className="space-y-1.5 max-h-52 overflow-y-auto mc-scroll">
                    {subscribers.length === 0 ? (
                      <div className="py-5 text-center text-xs text-white/40">
                        {search.trim()
                          ? "Подписчик не найден"
                          : "Нет обычных подписчиков для назначения"}
                      </div>
                    ) : (
                      subscribers.map((m) => (
                        <div
                          key={m.userId}
                          className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              name={m.displayName}
                              src={m.avatarUrl}
                              color={m.avatarColor}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <StyledName
                                text={m.displayName}
                                font={m.nameFont}
                                color={m.nameColor}
                                isPremium={m.isPremium}
                                className="text-xs font-medium text-white"
                              />
                              <div className="text-[10px] font-mono text-white/40 truncate">
                                @{m.username}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyId === m.userId}
                            onClick={() => void changeRole(m.userId, "admin", m.username)}
                            className="px-3 py-1.5 rounded-xl mc-neon-lime-btn disabled:opacity-50 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Shield className="w-3 h-3" />
                            Добавить
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
