"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  ImagePlus,
  Lock,
  Pause,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Avatar } from "@/components/BrandAndAvatar";
import { ReactionPickerModal } from "@/components/MediaAndReactionPickers";
import { RichText } from "@/components/RichTextAndComposer";
import { AnimatedEmoji, ModalPortal, StyledName } from "@/components/StyledText";
import {
  apiFetch,
  compressImage,
  formatTime,
  withSessionUrl,
} from "@/lib/client-utils";
import {
  PREMIUM_EMOJI_CATEGORIES,
  PREMIUM_EMOJIS,
  type PremiumEmojiCategoryId,
  parsePremiumReaction,
  toPremiumReactionKey,
} from "@/lib/premium-emojis";
import { stripFormattingTags } from "@/lib/text-format";
import type {
  PublicUser,
  StoryBgTheme,
  StoryDTO,
  StoryGroupDTO,
  StoryViewerDTO,
} from "@/lib/types";

const STORY_BG_STYLES: Record<
  StoryBgTheme,
  { label: string; css: string; dot: string }
> = {
  "obsidian-lime": {
    label: "Неон-лайм",
    css: "radial-gradient(circle at 20% 15%, rgba(200,255,0,0.45), transparent 52%), radial-gradient(circle at 85% 85%, rgba(34,229,139,0.35), transparent 55%), linear-gradient(155deg, #0b130f 0%, #06090d 100%)",
    dot: "linear-gradient(135deg, #C8FF00, #22E58B)",
  },
  aurora: {
    label: "Аврора",
    css: "radial-gradient(circle at 18% 18%, rgba(168,85,247,0.58), transparent 52%), radial-gradient(circle at 82% 72%, rgba(0,240,255,0.45), transparent 52%), linear-gradient(160deg, #0d0b22 0%, #07101f 100%)",
    dot: "linear-gradient(135deg, #A855F7, #00F0FF)",
  },
  "cyber-cyan": {
    label: "Кибер",
    css: "radial-gradient(circle at 75% 20%, rgba(56,189,248,0.55), transparent 50%), radial-gradient(circle at 22% 82%, rgba(34,211,238,0.38), transparent 52%), linear-gradient(160deg, #051421 0%, #070a14 100%)",
    dot: "linear-gradient(135deg, #38BDF8, #22D3EE)",
  },
  sunset: {
    label: "Закат",
    css: "radial-gradient(circle at 25% 20%, rgba(251,146,60,0.58), transparent 55%), radial-gradient(circle at 80% 80%, rgba(244,63,94,0.52), transparent 55%), linear-gradient(160deg, #1f0c14 0%, #0e0712 100%)",
    dot: "linear-gradient(135deg, #FB923C, #F43F5E)",
  },
  "royal-gold": {
    label: "Золото",
    css: "radial-gradient(circle at 30% 18%, rgba(250,204,21,0.52), transparent 52%), radial-gradient(circle at 78% 82%, rgba(217,119,6,0.4), transparent 55%), linear-gradient(160deg, #1a1406 0%, #090807 100%)",
    dot: "linear-gradient(135deg, #FDE047, #D97706)",
  },
  "midnight-rose": {
    label: "Розовый неон",
    css: "radial-gradient(circle at 22% 20%, rgba(255,46,147,0.55), transparent 52%), radial-gradient(circle at 82% 80%, rgba(192,132,252,0.45), transparent 55%), linear-gradient(160deg, #1c081a 0%, #0a0714 100%)",
    dot: "linear-gradient(135deg, #FF2E93, #C084FC)",
  },
};

const STORY_FREE_QUICK_REACTIONS = ["❤️", "🔥", "⚡", "😂", "👍"];
const STORY_PREMIUM_QUICK_REACTIONS = [
  toPremiumReactionKey("neon_heart"),
  toPremiumReactionKey("neon_fire"),
  toPremiumReactionKey("neon_bolt"),
  toPremiumReactionKey("neon_crown"),
  toPremiumReactionKey("neon_cat"),
];

function formatStoryAgo(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return "только что";
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ч назад`;
  return formatTime(iso);
}

/**
 * Strictly circular 1:1 avatar inner surface for story rings (never stretches from baseline/line-height).
 */
function CircularStoryAvatar({
  name,
  src,
  color = "#C8FF00",
}: {
  name: string;
  src?: string | null;
  color?: string;
}) {
  const resolvedSrc = withSessionUrl(src);
  const cleanName = stripFormattingTags(name);
  const parts = cleanName.split(/\s+/).filter(Boolean);
  const initials =
    parts.length === 0
      ? "MC"
      : parts.length === 1
        ? Array.from(parts[0]).slice(0, 2).join("").toUpperCase()
        : `${Array.from(parts[0])[0] ?? ""}${Array.from(parts[1])[0] ?? ""}`.toUpperCase();
  const isLight =
    color.toLowerCase() === "#c8ff00" || color.toLowerCase() === "#22e58b";

  if (resolvedSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={resolvedSrc}
        alt={cleanName || "История"}
        loading="lazy"
        decoding="async"
        className="block w-full h-full rounded-full object-cover object-center bg-[#181D26]"
      />
    );
  }

  return (
    <span
      style={{
        background: `linear-gradient(135deg, ${color} 0%, ${color}99 100%)`,
        color: isLight ? "#0A0C0F" : "#FFFFFF",
      }}
      className="w-full h-full rounded-full flex items-center justify-center text-sm font-bold tracking-tight leading-none select-none"
    >
      {initials}
    </span>
  );
}

export function StoriesBar({
  currentUser,
  groups,
  onOpenGroup,
  onCreateStory,
  onRequirePremium,
}: {
  currentUser: PublicUser;
  groups: StoryGroupDTO[];
  onOpenGroup: (groupIndex: number) => void;
  onCreateStory: () => void;
  onRequirePremium: () => void;
}) {
  const myGroupIndex = groups.findIndex((g) => g.isMine);
  const myGroup = myGroupIndex >= 0 ? groups[myGroupIndex] : null;
  const otherGroups = groups
    .map((g, idx) => ({ g, idx }))
    .filter((item) => !item.g.isMine);

  return (
    <div className="px-3 py-2 border-b border-white/[0.06] shrink-0">
      <div className="flex items-start gap-3 overflow-x-auto mc-format-scroll py-0.5">
        {/* My Story slot — strictly 54x54 circle */}
        <div className="flex flex-col items-center gap-1.5 shrink-0 w-[60px]">
          <div className="relative w-[54px] h-[54px] shrink-0">
            <button
              type="button"
              onClick={() => {
                if (myGroup) {
                  onOpenGroup(myGroupIndex);
                } else if (currentUser.isPremium) {
                  onCreateStory();
                } else {
                  onRequirePremium();
                }
              }}
              title={
                myGroup
                  ? "Открыть мою историю"
                  : currentUser.isPremium
                    ? "Опубликовать историю"
                    : "Публикация историй доступна только с MC Premium"
              }
              className={`w-[54px] h-[54px] aspect-square shrink-0 p-[2.5px] rounded-full flex items-center justify-center leading-none transition-transform active:scale-95 cursor-pointer ${
                myGroup
                  ? "mc-story-ring-mine"
                  : currentUser.isPremium
                    ? "bg-white/22 hover:bg-[#C8FF00]/75"
                    : "bg-white/14 hover:bg-white/25"
              }`}
            >
              <span className="w-full h-full aspect-square p-[2px] rounded-full bg-[#0A0E16] flex items-center justify-center overflow-hidden leading-none">
                <CircularStoryAvatar
                  name={currentUser.displayName}
                  src={currentUser.avatarUrl}
                  color={currentUser.avatarColor}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (currentUser.isPremium) onCreateStory();
                else onRequirePremium();
              }}
              aria-label="Добавить историю"
              title={
                currentUser.isPremium ? "Новая история" : "Только с MC Premium"
              }
              className={`absolute -bottom-0.5 -right-0.5 w-5 h-5 aspect-square shrink-0 rounded-full border-2 border-[#0A0E16] flex items-center justify-center leading-none cursor-pointer transition-transform hover:scale-110 ${
                currentUser.isPremium
                  ? "bg-[#C8FF00] text-[#080B0E] shadow-[0_0_10px_rgba(200,255,0,0.6)]"
                  : "bg-[#1B2230] text-[#C8FF00]"
              }`}
            >
              {currentUser.isPremium ? (
                <Plus className="w-3 h-3 stroke-[3]" />
              ) : (
                <Lock className="w-2.5 h-2.5" />
              )}
            </button>
          </div>
          <span className="text-[10px] leading-tight text-white/70 truncate w-full text-center font-medium">
            {myGroup ? `Моя (${myGroup.stories.length})` : "История"}
          </span>
        </div>

        {/* Network users' active stories — strictly 54x54 circles */}
        {otherGroups.map(({ g, idx }) => {
          const shortName =
            stripFormattingTags(g.user.displayName).split(/\s+/)[0] ||
            g.user.username;
          return (
            <button
              key={g.user.id}
              type="button"
              onClick={() => onOpenGroup(idx)}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[60px] group cursor-pointer"
              title={`${stripFormattingTags(g.user.displayName)} — ${g.stories.length} ист.`}
            >
              <div className="relative w-[54px] h-[54px] shrink-0">
                <span
                  className={`w-[54px] h-[54px] aspect-square shrink-0 p-[2.5px] rounded-full flex items-center justify-center leading-none transition-transform group-hover:scale-105 group-active:scale-95 ${
                    g.hasUnseen ? "mc-story-ring-unseen" : "mc-story-ring-seen"
                  }`}
                >
                  <span className="w-full h-full aspect-square p-[2px] rounded-full bg-[#0A0E16] flex items-center justify-center overflow-hidden leading-none">
                    <CircularStoryAvatar
                      name={g.user.displayName}
                      src={g.user.avatarUrl}
                      color={g.user.avatarColor}
                    />
                  </span>
                </span>
                {g.stories.length > 1 && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 aspect-square rounded-full bg-[#0E131D] border border-[#C8FF00]/65 text-[#C8FF00] text-[9px] font-mono font-bold flex items-center justify-center leading-none">
                    {g.stories.length}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] leading-tight truncate w-full text-center ${
                  g.hasUnseen ? "text-white font-semibold" : "text-white/50"
                }`}
              >
                {shortName}
              </span>
            </button>
          );
        })}

        {otherGroups.length === 0 && !myGroup && (
          <div className="self-center text-[11px] text-white/40 pl-1 leading-snug">
            {currentUser.isPremium
              ? "Опубликуйте первую историю — её увидит вся сеть ✨"
              : "Истории сети появятся здесь"}
          </div>
        )}
      </div>
    </div>
  );
}

export function StoryViewerModal({
  groups,
  initialGroupIndex,
  currentUser,
  onClose,
  onOpenCreate,
  onRequirePremium,
  onMarkedViewed,
  onReacted,
  onDeleted,
  onReplyToAuthor,
  onToast,
}: {
  groups: StoryGroupDTO[];
  initialGroupIndex: number;
  currentUser: PublicUser;
  onClose: () => void;
  onOpenCreate: () => void;
  onRequirePremium?: () => void;
  onMarkedViewed: (storyId: string, viewsCount: number) => void;
  onReacted: (
    storyId: string,
    reactions: Record<string, string[]>,
    myReactions: string[]
  ) => void;
  onDeleted: (storyId: string) => void;
  onReplyToAuthor: (author: PublicUser, text: string, story: StoryDTO) => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [groupIdx, setGroupIdx] = useState(
    Math.max(0, Math.min(groups.length - 1, initialGroupIndex))
  );
  const initialGroup = groups[Math.max(0, Math.min(groups.length - 1, initialGroupIndex))];
  const initialUnseenIdx = initialGroup
    ? Math.max(
        0,
        initialGroup.stories.findIndex((s) => !s.isViewedByMe)
      )
    : 0;
  const [storyIdx, setStoryIdx] = useState(initialUnseenIdx);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerDTO[]>([]);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [floatingEmoji, setFloatingEmoji] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const markedIdsRef = useRef<Set<string>>(new Set());
  const replyFocusedRef = useRef(false);
  const pointerDownAtRef = useRef<number>(0);

  const group = groups[groupIdx] ?? null;
  const story = group?.stories[storyIdx] ?? null;
  const isMine = Boolean(group?.isMine);
  const canDelete = Boolean(story && (isMine || currentUser.isBotOwner));

  const goNext = useCallback(() => {
    setShowViewers(false);
    setShowReactionPicker(false);
    setProgress(0);
    if (!group) {
      onClose();
      return;
    }
    if (storyIdx + 1 < group.stories.length) {
      setStoryIdx((prev) => prev + 1);
    } else if (groupIdx + 1 < groups.length) {
      const nextG = groups[groupIdx + 1];
      setGroupIdx((prev) => prev + 1);
      const firstUnseen = nextG.stories.findIndex((s) => !s.isViewedByMe);
      setStoryIdx(firstUnseen >= 0 ? firstUnseen : 0);
    } else {
      onClose();
    }
  }, [group, groupIdx, groups, onClose, storyIdx]);

  const goPrev = useCallback(() => {
    setShowViewers(false);
    setShowReactionPicker(false);
    setProgress(0);
    if (storyIdx > 0) {
      setStoryIdx((prev) => prev - 1);
    } else if (groupIdx > 0) {
      const prevG = groups[groupIdx - 1];
      setGroupIdx((prev) => prev - 1);
      setStoryIdx(Math.max(0, prevG.stories.length - 1));
    }
  }, [groupIdx, groups, storyIdx]);

  // Mark story as viewed once when opened
  useEffect(() => {
    if (!story || isMine || markedIdsRef.current.has(story.id)) return;
    markedIdsRef.current.add(story.id);
    apiFetch(`/api/stories/${encodeURIComponent(story.id)}/view`, {
      method: "POST",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok) {
          onMarkedViewed(story.id, Number(d.viewsCount ?? story.viewsCount));
        }
      })
      .catch(() => {});
  }, [isMine, onMarkedViewed, story]);

  // Smooth progress timer for image/text stories
  useEffect(() => {
    if (!story || story.mediaType === "video") return;
    if (paused || showViewers || showReactionPicker) return;

    const totalMs = Math.max(4, story.durationSec || 6) * 1000;
    const stepMs = 50;
    const increment = stepMs / totalMs;
    const id = window.setInterval(() => {
      if (replyFocusedRef.current) return;
      setProgress((prev) => {
        const next = prev + increment;
        if (next >= 1) {
          window.clearInterval(id);
          window.setTimeout(goNext, 0);
          return 1;
        }
        return next;
      });
    }, stepMs);

    return () => window.clearInterval(id);
  }, [goNext, paused, showReactionPicker, showViewers, story]);

  // Pause/resume video element cleanly
  useEffect(() => {
    const v = videoRef.current;
    if (!v || story?.mediaType !== "video") return;
    if (paused || showViewers || showReactionPicker) {
      v.pause();
    } else {
      void v.play().catch(() => {});
    }
  }, [paused, showReactionPicker, showViewers, story?.mediaType]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showReactionPicker) return;
      if (replyFocusedRef.current) {
        if (e.key === "Escape") onClose();
        return;
      }
      if (e.key === "Escape") {
        if (showViewers) setShowViewers(false);
        else onClose();
      } else if (e.key === "ArrowRight") {
        goNext();
      } else if (e.key === "ArrowLeft") {
        goPrev();
      } else if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goNext, goPrev, onClose, showReactionPicker, showViewers]);

  async function openViewersList() {
    if (!story || !isMine) return;
    setShowViewers(true);
    setLoadingViewers(true);
    try {
      const res = await apiFetch(`/api/stories/${encodeURIComponent(story.id)}/view`);
      if (res.ok) {
        const data = await res.json();
        setViewers(data.viewers ?? []);
      }
    } finally {
      setLoadingViewers(false);
    }
  }

  async function handleReact(emoji: string) {
    if (!story) return;
    if (parsePremiumReaction(emoji) && !currentUser.isPremium) {
      onToast("Премиум и неоновые реакции доступны только с MC Premium (199 ₽)");
      if (onRequirePremium) {
        onClose();
        onRequirePremium();
      }
      return;
    }
    const res = await apiFetch(`/api/stories/${encodeURIComponent(story.id)}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data?.error) onToast(data.error);
      if (data?.code === "PREMIUM_REQUIRED" && onRequirePremium) {
        onClose();
        onRequirePremium();
      }
      return;
    }
    if (data?.replaced) {
      onToast("Реакция заменена · До 3 реакций с MC Premium");
    }
    onReacted(story.id, data.reactions ?? {}, data.myReactions ?? []);
    if ((data.myReactions ?? []).includes(emoji)) {
      setFloatingEmoji(emoji);
      window.setTimeout(() => setFloatingEmoji(null), 750);
    }
  }

  async function handleDelete() {
    if (!story || !canDelete) return;
    const id = story.id;
    const res = await apiFetch(`/api/stories/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onToast("История удалена");
      onDeleted(id);
      if (group && group.stories.length <= 1) {
        onClose();
      } else if (storyIdx > 0) {
        setStoryIdx((p) => p - 1);
      }
    } else {
      onToast("Не удалось удалить историю");
    }
  }

  async function handleReplySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!group || !story || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await onReplyToAuthor(group.user, replyText.trim(), story);
      setReplyText("");
      onToast(`Ответ отправлен @${group.user.username}`);
    } catch {
      onToast("Не удалось отправить ответ");
    } finally {
      setSendingReply(false);
    }
  }

  if (!group || !story) return null;

  const bg = STORY_BG_STYLES[story.bgTheme] ?? STORY_BG_STYLES["obsidian-lime"];
  const mediaSrc = withSessionUrl(story.mediaUrl);
  const existingReactions = Object.entries(story.reactions ?? {}).filter(
    ([, arr]) => Array.isArray(arr) && arr.length > 0
  );
  const totalReactionCount = existingReactions.reduce(
    (sum, [, arr]) => sum + arr.length,
    0
  );

  // Merge active reactions placed on the story with quick reaction defaults
  const baseQuick = currentUser.isPremium
    ? STORY_PREMIUM_QUICK_REACTIONS
    : STORY_FREE_QUICK_REACTIONS;
  const displayReactionKeys = Array.from(
    new Set([...story.myReactions, ...baseQuick])
  ).slice(0, 6);

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[85] bg-black/92 backdrop-blur-2xl flex items-center justify-center sm:p-4 mc-animate-in select-none"
        onClick={onClose}
      >
        {/* Desktop side arrows */}
        {(groupIdx > 0 || storyIdx > 0) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="hidden sm:flex fixed left-6 top-1/2 -translate-y-1/2 z-[86] w-11 h-11 rounded-full mc-liquid-dock text-white/80 hover:text-[#C8FF00] items-center justify-center cursor-pointer"
            aria-label="Предыдущая история"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {(storyIdx + 1 < group.stories.length || groupIdx + 1 < groups.length) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="hidden sm:flex fixed right-6 top-1/2 -translate-y-1/2 z-[86] w-11 h-11 rounded-full mc-liquid-dock text-white/80 hover:text-[#C8FF00] items-center justify-center cursor-pointer"
            aria-label="Следующая история"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}

        {/* Story frame */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ background: bg.css }}
          className="relative w-full h-dvh sm:h-[min(88vh,780px)] sm:w-[min(92vw,430px)] sm:rounded-[32px] overflow-hidden border-0 sm:border sm:border-white/18 shadow-[0_30px_90px_rgba(0,0,0,0.85)] flex flex-col"
        >
          {/* Media layer */}
          {story.mediaType === "image" && mediaSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mediaSrc}
              alt="История"
              className="absolute inset-0 w-full h-full object-contain bg-black/45 pointer-events-none"
            />
          )}
          {story.mediaType === "video" && mediaSrc && (
            <video
              ref={videoRef}
              key={story.id}
              src={mediaSrc}
              autoPlay
              playsInline
              muted={muted}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  setProgress(Math.min(1, v.currentTime / v.duration));
                }
              }}
              onEnded={goNext}
              className="absolute inset-0 w-full h-full object-contain bg-black pointer-events-none"
            />
          )}

          {/* Top & Bottom subtle readability gradients */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/75 via-black/30 to-transparent z-10" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/85 via-black/45 to-transparent z-10" />

          {/* Tap zones (left 32% prev, right 68% next, hold >220ms pauses without advancing) */}
          <div
            className="absolute inset-0 z-10 flex"
            onPointerDown={() => {
              pointerDownAtRef.current = Date.now();
              setPaused(true);
            }}
            onPointerUp={() => setPaused(false)}
            onPointerCancel={() => setPaused(false)}
            onPointerLeave={() => setPaused(false)}
          >
            <div
              className="w-[32%] h-full cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                if (Date.now() - pointerDownAtRef.current > 220) return;
                goPrev();
              }}
            />
            <div
              className="w-[68%] h-full cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                if (Date.now() - pointerDownAtRef.current > 220) return;
                goNext();
              }}
            />
          </div>

          {/* Text story center card */}
          {story.mediaType === "text" && (
            <div className="pointer-events-none relative z-10 flex-1 flex items-center justify-center px-7 text-center">
              <div className="text-xl sm:text-2xl font-semibold text-white leading-relaxed drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)] break-words max-w-full">
                <RichText text={story.caption} isOutgoing={false} />
              </div>
            </div>
          )}

          {/* Floating reaction pop (supports both Unicode and Neon/Premium animated WebP!) */}
          {floatingEmoji && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
              <div className="mc-reaction-pop drop-shadow-[0_12px_32px_rgba(0,0,0,0.75)]">
                <AnimatedEmoji
                  emoji={floatingEmoji}
                  className="text-7xl"
                  imgSizeClass="w-24 h-24"
                />
              </div>
            </div>
          )}

          {/* Top segmented progress bars + author header */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-x-0 top-0 z-20 px-3 pt-3 mc-safe-top space-y-2.5"
          >
            <div className="flex items-center gap-1">
              {group.stories.map((s, idx) => {
                const fillPct =
                  idx < storyIdx ? 100 : idx === storyIdx ? Math.round(progress * 100) : 0;
                return (
                  <div
                    key={s.id}
                    className="h-[3px] flex-1 rounded-full bg-white/30 overflow-hidden"
                  >
                    <div
                      style={{ width: `${fillPct}%` }}
                      className="h-full rounded-full bg-[#C8FF00] transition-[width] duration-75"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  name={group.user.displayName}
                  src={group.user.avatarUrl}
                  color={group.user.avatarColor}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate flex items-center gap-1">
                    <StyledName
                      text={group.user.displayName}
                      font={group.user.nameFont}
                      color={group.user.nameColor}
                      isPremium={group.user.isPremium}
                    />
                  </div>
                  <div className="text-[10px] text-white/65 font-mono truncate">
                    @{group.user.username} · {formatStoryAgo(story.createdAt)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {story.mediaType === "video" && (
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
                    title={muted ? "Включить звук" : "Выключить звук"}
                  >
                    {muted ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
                  title={paused ? "Продолжить" : "Пауза"}
                >
                  {paused ? (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  )}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    className="w-8 h-8 rounded-full bg-black/45 hover:bg-[#FF4D5E] text-white flex items-center justify-center cursor-pointer transition-colors"
                    title="Удалить историю"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
                  title="Закрыть"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Bottom caption + controls */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 z-20 px-3.5 pb-3.5 mc-safe-bottom space-y-2.5"
          >
            {story.mediaType !== "text" && story.caption && (
              <div className="px-3.5 py-2 rounded-2xl bg-black/55 backdrop-blur-md border border-white/12 text-xs sm:text-sm text-white leading-relaxed text-center break-words">
                <RichText text={story.caption} isOutgoing={false} />
              </div>
            )}

            {isMine ? (
              <div className="space-y-2">
                {existingReactions.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {existingReactions.slice(0, 8).map(([key, uids]) => (
                      <span
                        key={key}
                        className="px-2 py-0.5 rounded-full bg-black/55 border border-white/15 text-xs text-white inline-flex items-center gap-1"
                      >
                        <AnimatedEmoji emoji={key} imgSizeClass="w-4 h-4" />
                        <span className="font-mono text-[10px] font-bold">
                          {uids.length}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void openViewersList()}
                    className="flex-1 py-2.5 px-3.5 rounded-2xl mc-liquid-dock text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer hover:border-[#C8FF00]/50"
                  >
                    <Eye className="w-4 h-4 text-[#C8FF00]" />
                    <span>Просмотров: {story.viewsCount}</span>
                    {totalReactionCount > 0 && (
                      <span className="text-[#C8FF00] font-mono">
                        · {totalReactionCount} реакц.
                      </span>
                    )}
                  </button>
                  {currentUser.isPremium && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCreate();
                      }}
                      className="py-2.5 px-3.5 rounded-2xl mc-neon-lime-btn text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>Ещё</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {displayReactionKeys.map((em) => {
                    const active = story.myReactions.includes(em);
                    const cnt = story.reactions?.[em]?.length ?? 0;
                    return (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void handleReact(em)}
                        className={`h-8 px-2.5 rounded-full text-sm inline-flex items-center gap-1 backdrop-blur-md border transition-all cursor-pointer active:scale-90 ${
                          active
                            ? "bg-[#C8FF00]/28 border-[#C8FF00] text-[#C8FF00] scale-105 shadow-[0_0_14px_rgba(200,255,0,0.35)]"
                            : "bg-black/50 border-white/18 text-white hover:bg-black/70"
                        }`}
                      >
                        <AnimatedEmoji emoji={em} imgSizeClass="w-5 h-5" />
                        {cnt > 0 && (
                          <span className="text-[10px] font-mono font-bold">{cnt}</span>
                        )}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setShowReactionPicker(true)}
                    title="Все реакции, Неон и Премиум"
                    aria-label="Выбрать премиум или неоновую реакцию"
                    className="h-8 w-8 rounded-full bg-[#C8FF00]/22 hover:bg-[#C8FF00]/35 border border-[#C8FF00]/55 text-[#C8FF00] flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>

                <form onSubmit={handleReplySubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onFocus={() => {
                      replyFocusedRef.current = true;
                      setPaused(true);
                    }}
                    onBlur={() => {
                      replyFocusedRef.current = false;
                      setPaused(false);
                    }}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Ответить на историю..."
                    className="flex-1 px-4 py-2.5 rounded-full bg-black/55 backdrop-blur-xl border border-white/20 focus:border-[#C8FF00] text-xs text-white placeholder:text-white/55 outline-none"
                  />
                  {replyText.trim() && (
                    <button
                      type="submit"
                      disabled={sendingReply}
                      className="w-10 h-10 rounded-full mc-neon-lime-btn flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  )}
                </form>
              </div>
            )}
          </div>

          {/* Own story viewers drawer */}
          {showViewers && isMine && (
            <div
              className="absolute inset-0 z-30 bg-black/60 backdrop-blur-sm flex items-end"
              onClick={() => setShowViewers(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-h-[65%] rounded-t-3xl mc-liquid-modal flex flex-col overflow-hidden mc-animate-in"
              >
                <div className="px-4 py-3 border-b border-white/[0.09] flex items-center justify-between">
                  <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-[#C8FF00]" />
                    Просмотрели ({viewers.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowViewers(false)}
                    className="w-7 h-7 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-3 overflow-y-auto mc-scroll space-y-1.5 flex-1">
                  {loadingViewers ? (
                    <div className="py-8 text-center text-xs text-white/45">
                      Загрузка...
                    </div>
                  ) : viewers.length === 0 ? (
                    <div className="py-8 text-center text-xs text-white/45">
                      Историю ещё никто не посмотрел
                    </div>
                  ) : (
                    viewers.map((v) => (
                      <div
                        key={v.userId}
                        className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/[0.04]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={v.displayName}
                            src={v.avatarUrl}
                            color={v.avatarColor}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <StyledName
                              text={v.displayName}
                              font={v.nameFont}
                              color={v.nameColor}
                              isPremium={v.isPremium}
                              className="text-xs font-semibold text-white"
                            />
                            <div className="text-[10px] font-mono text-white/40 truncate">
                              @{v.username}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-white/45 shrink-0">
                          {formatTime(v.viewedAt)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full Reaction & Neon/Premium Picker inside Story Viewer */}
      {showReactionPicker && (
        <ReactionPickerModal
          zIndexClass="z-[92]"
          isPremium={currentUser.isPremium}
          selectedEmojis={story.myReactions}
          onRequirePremium={() => {
            onClose();
            onRequirePremium?.();
          }}
          onPick={(emojiKey) => void handleReact(emojiKey)}
          onClose={() => setShowReactionPicker(false)}
        />
      )}
    </ModalPortal>
  );
}

export function CreateStoryModal({
  onClose,
  onPublished,
  onToast,
}: {
  onClose: () => void;
  onPublished: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [mode, setMode] = useState<"media" | "text">("media");
  const [bgTheme, setBgTheme] = useState<StoryBgTheme>("obsidian-lime");
  const [caption, setCaption] = useState("");
  const [peCat, setPeCat] = useState<PremiumEmojiCategoryId>("neon");
  const [ttlHours, setTtlHours] = useState<6 | 12 | 24 | 48>(24);
  const [media, setMedia] = useState<{
    url: string;
    type: "image" | "video";
    mime: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const visiblePe = useMemo(
    () => PREMIUM_EMOJIS.filter((p) => p.category === peCat),
    [peCat]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const isImg = file.type.startsWith("image/") && file.type !== "image/svg+xml";
    const isVid = file.type.startsWith("video/");
    if (!isImg && !isVid) {
      setError("Выберите фото (JPG/PNG/WebP/GIF) или видео (MP4/WebM)");
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const prepared = isImg
        ? await compressImage(file, {
            maxDimension: 1600,
            quality: 0.88,
            maxRawBytes: 2.5 * 1024 * 1024,
          })
        : file;
      const fd = new FormData();
      fd.append("file", prepared);
      const res = await apiFetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        setError(data?.error ?? "Не удалось загрузить файл");
        return;
      }
      setMedia({
        url: data.url,
        type: isVid ? "video" : "image",
        mime: data.mimeType || file.type,
      });
    } catch {
      setError("Ошибка сети при загрузке");
    } finally {
      setUploading(false);
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (publishing || uploading) return;
    setError(null);

    if (mode === "text" && !caption.trim()) {
      setError("Напишите текст для истории");
      return;
    }
    if (mode === "media" && !media) {
      setError("Загрузите фото или видео для истории");
      return;
    }

    setPublishing(true);
    try {
      const res = await apiFetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaType: mode === "text" ? "text" : media!.type,
          mediaUrl: mode === "text" ? null : media!.url,
          mediaMime: mode === "text" ? null : media!.mime,
          caption: caption.trim(),
          bgTheme,
          ttlHours,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Не удалось опубликовать историю");
        return;
      }
      onToast("История опубликована для всей сети! ✨");
      await onPublished();
      onClose();
    } catch {
      setError("Ошибка сети");
    } finally {
      setPublishing(false);
    }
  }

  const previewSrc = withSessionUrl(media?.url);
  const currentBg = STORY_BG_STYLES[bgTheme];

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[75] bg-black/84 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in flex flex-col max-h-[90vh]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-3.5 border-b border-white/[0.09] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl mc-neon-lime-btn flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="mc-font-display text-sm font-semibold text-white">
                  Новая история
                </h3>
                <p className="text-[10px] text-white/45">
                  MC Premium · увидят все пользователи сети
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

          <form
            onSubmit={handlePublish}
            className="p-4 space-y-3 overflow-y-auto mc-scroll"
          >
            {/* Mode switch */}
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/45 border border-white/[0.08] gap-1">
              <button
                type="button"
                onClick={() => setMode("media")}
                className={`py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  mode === "media"
                    ? "bg-[#C8FF00] text-[#0A0C0F]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Фото / Видео
              </button>
              <button
                type="button"
                onClick={() => setMode("text")}
                className={`py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  mode === "text"
                    ? "bg-[#C8FF00] text-[#0A0C0F]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                Текст
              </button>
            </div>

            {/* Live Preview Canvas */}
            {mode === "media" ? (
              <div>
                {previewSrc && media ? (
                  <div
                    style={{ background: currentBg.css }}
                    className="relative h-56 rounded-2xl overflow-hidden border border-white/15 flex items-center justify-center"
                  >
                    {media.type === "video" ? (
                      <video
                        src={previewSrc}
                        controls
                        playsInline
                        muted
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewSrc}
                        alt="Превью истории"
                        className="w-full h-full object-contain"
                      />
                    )}
                    {caption.trim() && (
                      <div className="pointer-events-none absolute inset-x-3 bottom-2.5 px-3 py-1.5 rounded-xl bg-black/60 backdrop-blur-md text-xs text-white text-center truncate">
                        <RichText text={caption} isOutgoing={false} />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setMedia(null)}
                      className="absolute top-2.5 right-2.5 p-2 rounded-xl bg-black/70 hover:bg-[#FF4D5E] text-white cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    style={{ background: currentBg.css }}
                    className="w-full h-44 rounded-2xl border border-dashed border-[#C8FF00]/45 hover:border-[#C8FF00] flex flex-col items-center justify-center gap-2 text-xs text-white/80 hover:text-[#C8FF00] transition-all cursor-pointer"
                  >
                    <ImagePlus className="w-8 h-8 text-[#C8FF00]" />
                    <span className="font-semibold">
                      {uploading ? "Загрузка медиа..." : "Выбрать фото или видео"}
                    </span>
                    <span className="text-[10px] text-white/45">
                      JPG, PNG, WebP, GIF, MP4, WebM до 25 МБ
                    </span>
                  </button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </div>
            ) : (
              <div
                style={{ background: currentBg.css }}
                className="h-48 rounded-2xl border border-white/15 p-5 flex items-center justify-center text-center overflow-hidden"
              >
                <div className="text-lg font-semibold text-white leading-relaxed break-words max-w-full">
                  {caption.trim() ? (
                    <RichText text={caption} isOutgoing={false} />
                  ) : (
                    <span className="text-white/40">Ваш текст появится здесь...</span>
                  )}
                </div>
              </div>
            )}

            {/* Background theme dots */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-white/55">Фон:</span>
              <div className="flex items-center gap-2">
                {(
                  Object.entries(STORY_BG_STYLES) as Array<
                    [StoryBgTheme, (typeof STORY_BG_STYLES)[StoryBgTheme]]
                  >
                ).map(([id, info]) => (
                  <button
                    key={id}
                    type="button"
                    title={info.label}
                    onClick={() => setBgTheme(id)}
                    style={{ background: info.dot }}
                    className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                      bgTheme === id
                        ? "ring-2 ring-white scale-115"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Caption / text input + full categorized 100 Neon & Premium emojis */}
            <div className="space-y-1.5">
              <textarea
                rows={2}
                maxLength={600}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={
                  mode === "text"
                    ? "Напишите что-нибудь яркое..."
                    : "Добавить подпись и премиум-эмодзи..."
                }
                className="w-full px-3.5 py-2 rounded-2xl bg-[#121824] border border-white/[0.1] focus:border-[#C8FF00]/75 text-xs sm:text-sm text-white placeholder:text-white/35 outline-none resize-none"
              />
              <div className="flex items-center gap-1 overflow-x-auto mc-format-scroll">
                {PREMIUM_EMOJI_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPeCat(c.id)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                      peCat === c.id
                        ? "bg-[#C8FF00]/22 text-[#C8FF00] border border-[#C8FF00]/45"
                        : "text-white/55 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    {c.icon} {c.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto mc-format-scroll py-1 px-1.5 rounded-xl bg-black/35 border border-white/[0.07]">
                {visiblePe.map((pe) => (
                  <button
                    key={pe.id}
                    type="button"
                    title={pe.label}
                    onClick={() => setCaption((p) => `${p}[pe:${pe.id}]`)}
                    className="w-8 h-8 rounded-lg hover:bg-white/12 flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pe.src}
                      alt={pe.fallback}
                      loading="lazy"
                      decoding="async"
                      className="w-6 h-6 object-contain"
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* TTL Selector */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-white/55 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#C8FF00]" />
                Срок показа:
              </span>
              <div className="flex items-center gap-1">
                {([6, 12, 24, 48] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setTtlHours(h)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer border transition-colors ${
                      ttlHours === h
                        ? "bg-[#C8FF00]/20 border-[#C8FF00]/60 text-[#C8FF00]"
                        : "bg-white/[0.04] border-white/10 text-white/60 hover:text-white"
                    }`}
                  >
                    {h}ч
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/12 border border-[#FF4D5E]/30 rounded-xl px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={publishing || uploading}
              className="w-full py-3 rounded-2xl mc-neon-lime-btn disabled:opacity-50 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {publishing ? "Публикация..." : "Опубликовать историю"}
            </button>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
