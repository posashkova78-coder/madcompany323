"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCheck,
  ChevronRight,
  Eye,
  Film,
  Forward,
  Lock,
  MessageCircle,
  Search,
  Send,
  Sparkles,
  Sticker,
  X,
} from "lucide-react";
import { AnimatedEmoji, ModalPortal, StyledName } from "@/components/StyledText";
import {
  formatBytes,
  formatTime,
  formatViews,
  withSessionUrl,
} from "@/lib/client-utils";
import {
  GIF_CATEGORIES,
  type GifItem,
  loadCachedGifCatalog,
} from "@/lib/gifs";
import {
  NEON_PREMIUM_EMOJIS,
  PREMIUM_EMOJIS,
  PREMIUM_EMOJIS_COUNT,
  toPremiumReactionKey,
} from "@/lib/premium-emojis";
import {
  ANIMATED_REACTIONS,
  ANIMATED_REACTIONS_COUNT,
  REACTION_CATEGORY_META,
  type ReactionCategoryId,
} from "@/lib/reactions";
import {
  getStickerMetaByUrl,
  STICKER_PACKS,
  type StickerItem,
} from "@/lib/stickers";
import type { MessageDTO } from "@/lib/types";

export type { GifItem, StickerItem };

/**
 * Rich animated sticker renderer with ambient glow aura, orbiting neon particles,
 * and dedicated multi-layered neon-tube showcase for "Неон PRO" stickers.
 */
function AnimatedStickerStage({
  sticker,
  url,
  alt,
  size = "chat",
}: {
  sticker: StickerItem | null;
  url: string;
  alt: string;
  size?: "chat" | "picker-neon" | "picker-fx";
}) {
  const isNeon = sticker?.isNeon || url.includes("/stickers/neon/");
  const glow = sticker?.glow ?? "#C8FF00";
  const fx = sticker?.fx ?? (isNeon ? "neon-tube" : "float-glow");
  const styleVar = { "--stk-glow": glow } as React.CSSProperties;

  if (size === "picker-neon") {
    return (
      <div
        style={styleVar}
        className="relative w-full h-full flex items-center justify-center p-1.5"
      >
        <span className="pointer-events-none absolute inset-2 rounded-full mc-stk-aura opacity-45 blur-xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="relative z-10 w-full h-full object-contain mc-stk-neon-tube select-none"
        />
      </div>
    );
  }

  if (size === "picker-fx") {
    return (
      <div
        style={styleVar}
        className="relative w-full h-full flex items-center justify-center p-2"
      >
        <span className="pointer-events-none absolute inset-2.5 rounded-full mc-stk-aura opacity-35 blur-md" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          className={`relative z-10 w-full h-full object-contain mc-stk-${fx} select-none`}
        />
      </div>
    );
  }

  // Chat stage — maximum visual impact!
  return (
    <div
      style={styleVar}
      className={`relative flex items-center justify-center select-none ${
        isNeon ? "w-44 h-44 sm:w-48 sm:h-48" : "w-36 h-36 sm:w-40 sm:h-40"
      }`}
    >
      {/* Pulsing ambient radial glow */}
      <span
        className={`pointer-events-none absolute rounded-full mc-stk-aura ${
          isNeon ? "inset-2 blur-2xl opacity-55" : "inset-4 blur-xl opacity-40"
        }`}
      />
      {/* Subtle orbiting neon spark particles */}
      <span className="pointer-events-none absolute inset-1 mc-stk-orbit">
        <span
          style={{ backgroundColor: glow, boxShadow: `0 0 10px ${glow}` }}
          className="absolute top-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full opacity-90"
        />
        <span
          style={{ backgroundColor: "#FFFFFF", boxShadow: `0 0 8px ${glow}` }}
          className="absolute bottom-2 left-4 w-1 h-1 rounded-full opacity-75"
        />
        <span
          style={{ backgroundColor: glow, boxShadow: `0 0 8px ${glow}` }}
          className="absolute top-1/2 right-1.5 w-1 h-1 rounded-full opacity-80"
        />
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={`relative z-10 object-contain mc-stk-${fx} ${
          isNeon ? "w-40 h-40 sm:w-44 sm:h-44" : "w-28 h-28 sm:w-32 sm:h-32"
        }`}
      />
    </div>
  );
}

/**
 * Smooth lazy-loaded GIF tile with IntersectionObserver + skeleton fade-in.
 */
function LazyGifTile({
  gif,
  onClick,
  busy,
}: {
  gif: GifItem;
  onClick: () => void;
  busy: boolean;
}) {
  const tileRef = useRef<HTMLButtonElement | null>(null);
  const [inView, setInView] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = tileRef.current;
    if (!el || inView) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  return (
    <button
      ref={tileRef}
      type="button"
      onClick={onClick}
      disabled={busy}
      title={gif.title}
      className="relative aspect-square rounded-2xl overflow-hidden bg-[#111722] border border-white/[0.1] hover:border-[#C8FF00]/80 active:scale-[0.97] transition-all cursor-pointer group disabled:opacity-50"
    >
      {!loaded && !failed && <div className="absolute inset-0 mc-skeleton" />}
      {failed ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#222A3B] to-[#11151D] px-2 text-center">
          <Film className="w-6 h-6 text-[#C8FF00]" />
          <span className="text-[10px] text-white/65 line-clamp-2">{gif.title}</span>
        </div>
      ) : inView ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={gif.url}
          alt={gif.title}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover group-hover:scale-[1.05] transition-all duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}
      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[9px] font-bold text-white">
        GIF
      </span>
      {busy && (
        <span className="absolute inset-0 bg-black/55 flex items-center justify-center">
          <span className="w-5 h-5 border-2 border-white/30 border-t-[#C8FF00] rounded-full animate-spin" />
        </span>
      )}
    </button>
  );
}

export function MediaPicker({
  initialTab,
  isPremium = false,
  onRequirePremium,
  onPickGif,
  onPickSticker,
  onClose,
}: {
  initialTab: "gif" | "sticker";
  isPremium?: boolean;
  onRequirePremium?: () => void;
  onPickGif: (gif: GifItem) => Promise<void>;
  onPickSticker: (sticker: StickerItem) => Promise<void>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"gif" | "sticker">(initialTab);
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [packId, setPackId] = useState(STICKER_PACKS[0].id);
  const [limit, setLimit] = useState(27);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    loadCachedGifCatalog()
      .then((list) => {
        if (!active) return;
        setGifs(list);
        if (list.length === 0) setError("Медиатека временно недоступна");
      })
      .catch(() => {
        if (active) setError("Не удалось загрузить библиотеку GIF");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const gifCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: gifs.length };
    for (const g of gifs) {
      counts[g.categoryId] = (counts[g.categoryId] ?? 0) + 1;
    }
    return counts;
  }, [gifs]);

  const filteredGifs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return gifs.filter(
      (g) =>
        (category === "all" || g.categoryId === category) &&
        (!q || g.searchText.includes(q))
    );
  }, [gifs, category, query]);

  useEffect(() => {
    if (tab !== "gif") return;
    const el = sentinelRef.current;
    if (!el || limit >= filteredGifs.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setLimit((prev) => Math.min(filteredGifs.length, prev + 27));
        }
      },
      { rootMargin: "220px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [filteredGifs.length, limit, tab]);

  const activePack = STICKER_PACKS.find((p) => p.id === packId) ?? STICKER_PACKS[0];
  const isNeonPack = activePack.id === "neon-pro";

  async function handleGif(g: GifItem) {
    if (sendingId) return;
    setSendingId(g.id);
    setError(null);
    try {
      await onPickGif(g);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отправить GIF");
    } finally {
      setSendingId(null);
    }
  }

  async function handleSticker(s: StickerItem) {
    if (!isPremium) {
      onRequirePremium?.();
      return;
    }
    if (sendingId) return;
    setSendingId(s.id);
    setError(null);
    try {
      await onPickSticker(s);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отправить стикер");
    } finally {
      setSendingId(null);
    }
  }

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in flex flex-col max-h-[85vh]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-4 py-3 border-b border-white/[0.1] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-black/45 border border-white/[0.1]">
              <button
                type="button"
                onClick={() => {
                  setTab("gif");
                  setError(null);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                  tab === "gif"
                    ? "bg-[#C8FF00] text-[#0A0C0F] shadow-[0_4px_14px_rgba(200,255,0,0.3)]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                GIF ({gifs.length || 300})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("sticker");
                  setError(null);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                  tab === "sticker"
                    ? "bg-[#C8FF00] text-[#0A0C0F] shadow-[0_4px_14px_rgba(200,255,0,0.3)]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <Sticker className="w-3.5 h-3.5" />
                <span>Аним. стикеры</span>
                {!isPremium ? (
                  <Lock className="w-3 h-3 opacity-80" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-[#FF4D5E]/12 border border-[#FF4D5E]/30 text-xs text-[#FF8591]">
              {error}
            </div>
          )}

          {tab === "gif" ? (
            <>
              <div className="p-3 pb-2 space-y-2 border-b border-white/[0.08]">
                <div className="relative">
                  <Search className="w-4 h-4 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLimit(27);
                    }}
                    placeholder={`Поиск среди ${gifs.length || 300} GIF (агамка, кот, реакция, кино)...`}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#121822] border border-white/[0.1] focus:border-[#C8FF00]/65 text-xs text-white placeholder:text-white/35 outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto mc-format-scroll pb-0.5">
                  {GIF_CATEGORIES.map((cat) => {
                    const cnt = gifCategoryCounts[cat.id];
                    const labelText =
                      cat.id === "all"
                        ? `Все (${cnt || 300})`
                        : cnt
                          ? `${cat.label} · ${cnt}`
                          : cat.label;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setCategory(cat.id);
                          setLimit(27);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors border ${
                          category === cat.id
                            ? "bg-[#C8FF00]/18 border-[#C8FF00]/55 text-[#C8FF00]"
                            : "bg-white/[0.04] border-white/[0.08] text-white/60 hover:text-white"
                        }`}
                      >
                        {cat.icon} {labelText}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 overflow-y-auto mc-scroll flex-1">
                {loading ? (
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 9 }).map((_, i) => (
                      <div key={i} className="aspect-square rounded-2xl mc-skeleton" />
                    ))}
                  </div>
                ) : filteredGifs.length === 0 ? (
                  <div className="py-12 text-center text-xs text-white/45">
                    Ничего не найдено
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {filteredGifs.slice(0, limit).map((g) => (
                        <LazyGifTile
                          key={g.id}
                          gif={g}
                          busy={sendingId === g.id}
                          onClick={() => void handleGif(g)}
                        />
                      ))}
                    </div>
                    {filteredGifs.length > limit && (
                      <div ref={sentinelRef} className="pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setLimit((prev) => Math.min(filteredGifs.length, prev + 30))
                          }
                          className="w-full py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white/75 cursor-pointer"
                        >
                          Загрузить ещё ({filteredGifs.length - limit})
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          ) : !isPremium ? (
            <div className="p-8 flex-1 flex flex-col items-center justify-center text-center space-y-4 bg-[#070A10]/60">
              <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#C8FF00]/20 via-[#00F0FF]/15 to-[#A855F7]/20 border border-[#C8FF00]/45 flex items-center justify-center shadow-[0_0_32px_rgba(200,255,0,0.2)]">
                <Lock className="w-7 h-7 text-[#C8FF00]" />
              </div>
              <div className="space-y-1.5 max-w-xs">
                <h4 className="mc-font-display text-sm font-semibold text-white">
                  Стикеры только для Premium
                </h4>
                <p className="text-xs text-white/55 leading-relaxed">
                  Эксклюзивные анимированные стикеры и светящийся пак{" "}
                  <strong className="text-[#C8FF00]">«Неон PRO»</strong> доступны
                  исключительно пользователям с активной подпиской{" "}
                  <strong className="text-white">MC Premium</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRequirePremium?.()}
                className="px-6 py-3 rounded-2xl mc-neon-lime-btn text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Подключить MC Premium
              </button>
            </div>
          ) : (
            <>
              <div className="px-3 py-2.5 border-b border-white/[0.08] flex items-center gap-1.5 overflow-x-auto mc-format-scroll">
                {STICKER_PACKS.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => setPackId(pack.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all inline-flex items-center gap-1.5 border ${
                      packId === pack.id
                        ? "bg-[#C8FF00]/18 text-[#C8FF00] border-[#C8FF00]/50 shadow-[0_0_16px_rgba(200,255,0,0.16)]"
                        : "text-white/60 hover:text-white hover:bg-white/[0.06] border-transparent"
                    }`}
                  >
                    <span>{pack.icon}</span>
                    <span>{pack.title}</span>
                    {pack.badge && (
                      <span className="px-1.5 py-[1px] rounded-md bg-[#C8FF00] text-[#080B0E] text-[9px] font-extrabold">
                        {pack.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="p-3 overflow-y-auto mc-scroll flex-1 bg-[#070A10]/60">
                <div
                  className={
                    isNeonPack
                      ? "grid grid-cols-3 sm:grid-cols-4 gap-2.5"
                      : "grid grid-cols-4 sm:grid-cols-5 gap-2"
                  }
                >
                  {activePack.stickers.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={sendingId !== null}
                      onClick={() => void handleSticker(s)}
                      title={s.title}
                      className={`relative aspect-square rounded-2xl border transition-all cursor-pointer disabled:opacity-50 overflow-hidden group ${
                        isNeonPack
                          ? "bg-[#090D16]/90 border-white/[0.1] hover:border-[#C8FF00]/70 hover:scale-[1.03] active:scale-95"
                          : "bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.08] hover:border-[#C8FF00]/55 hover:scale-[1.04] active:scale-95"
                      }`}
                    >
                      <AnimatedStickerStage
                        sticker={s}
                        url={s.src}
                        alt={s.title}
                        size={isNeonPack ? "picker-neon" : "picker-fx"}
                      />
                      {isNeonPack && (
                        <span className="absolute bottom-1 inset-x-1 text-center text-[9px] font-medium text-white/65 truncate pointer-events-none">
                          {s.title}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}

/**
 * Full 150 Animated Reactions Picker Modal.
 */
export function ReactionPickerModal({
  selectedEmojis = [],
  isPremium = false,
  onRequirePremium,
  onPick,
  onClose,
  zIndexClass = "z-[75]",
}: {
  selectedEmojis?: string[];
  isPremium?: boolean;
  onRequirePremium?: () => void;
  onPick: (emoji: string) => void;
  onClose: () => void;
  zIndexClass?: string;
}) {
  const [mode, setMode] = useState<"standard" | "neon" | "premium">(
    isPremium ? "neon" : "standard"
  );
  const [cat, setCat] = useState<"all" | ReactionCategoryId>("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return ANIMATED_REACTIONS.filter((r) => r.search.includes(q));
    }
    if (cat === "all") return ANIMATED_REACTIONS;
    return ANIMATED_REACTIONS.filter((r) => r.category === cat);
  }, [cat, search]);

  const premiumList = useMemo(() => {
    const base = mode === "neon" ? NEON_PREMIUM_EMOJIS : PREMIUM_EMOJIS;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((p) => p.search.includes(q));
  }, [mode, search]);

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 ${zIndexClass} bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4`}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Анимированные реакции"
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in"
        >
          <div className="px-4 py-3 border-b border-white/[0.09] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#C8FF00]" />
              <span className="text-sm font-semibold text-white">Реакции</span>
              <span className="px-2 py-0.5 rounded-full bg-[#C8FF00]/15 border border-[#C8FF00]/35 text-[10px] font-mono font-bold text-[#C8FF00]">
                {isPremium ? `${selectedEmojis.length}/3` : `${selectedEmojis.length}/1`}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 pb-2 space-y-2">
            <div className="grid grid-cols-3 p-0.5 rounded-xl bg-black/45 border border-white/[0.08] gap-0.5">
              <button
                type="button"
                onClick={() => setMode("neon")}
                className={`py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  mode === "neon"
                    ? "bg-[#C8FF00] text-[#0A0C0F]"
                    : "text-[#C8FF00]/85 hover:text-[#C8FF00]"
                }`}
              >
                <span>⚡ Неон ({NEON_PREMIUM_EMOJIS.length})</span>
                {!isPremium && <Lock className="w-2.5 h-2.5" />}
              </button>
              <button
                type="button"
                onClick={() => setMode("premium")}
                className={`py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  mode === "premium"
                    ? "bg-[#C8FF00] text-[#0A0C0F]"
                    : "text-white/65 hover:text-white"
                }`}
              >
                <span>PRO ({PREMIUM_EMOJIS_COUNT})</span>
                {!isPremium && <Lock className="w-2.5 h-2.5" />}
              </button>
              <button
                type="button"
                onClick={() => setMode("standard")}
                className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  mode === "standard"
                    ? "bg-white/15 text-white"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Все ({ANIMATED_REACTIONS_COUNT})
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск реакции (неон, сердце, огонь, кот)..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#121822] border border-white/[0.09] focus:border-[#C8FF00]/65 text-xs text-white placeholder:text-white/30 outline-none"
              />
            </div>

            {mode === "standard" && !search.trim() && (
              <div className="flex items-center gap-1 overflow-x-auto mc-format-scroll pb-0.5">
                <button
                  type="button"
                  onClick={() => setCat("all")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    cat === "all"
                      ? "bg-[#C8FF00] text-[#0A0C0F]"
                      : "text-white/55 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  Все ({ANIMATED_REACTIONS_COUNT})
                </button>
                {REACTION_CATEGORY_META.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCat(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      cat === c.id
                        ? "bg-[#C8FF00]/22 text-[#C8FF00] border border-[#C8FF00]/45"
                        : "text-white/55 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    {c.icon} {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="p-3 pt-1 max-h-72 overflow-y-auto mc-scroll">
            {mode !== "standard" ? (
              !isPremium ? (
                <div className="py-8 px-4 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#C8FF00]/15 border border-[#C8FF00]/35 text-[#C8FF00] flex items-center justify-center mx-auto">
                    <Lock className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-white/70 leading-relaxed">
                    <strong className="text-[#C8FF00]">20 неоновых</strong> и все{" "}
                    <strong className="text-white">{PREMIUM_EMOJIS_COUNT} премиум-реакций</strong>{" "}
                    доступны с подпиской <strong className="text-white">MC Premium (199 ₽)</strong>.
                  </p>
                  {onRequirePremium && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequirePremium();
                      }}
                      className="px-4 py-2 rounded-xl mc-neon-lime-btn text-xs font-bold cursor-pointer"
                    >
                      Подключить MC Premium
                    </button>
                  )}
                </div>
              ) : premiumList.length === 0 ? (
                <div className="py-8 text-center text-xs text-white/45">
                  Ничего не найдено
                </div>
              ) : (
                <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5">
                  {premiumList.map((pe) => {
                    const key = toPremiumReactionKey(pe.id);
                    const active = selectedEmojis.includes(key);
                    return (
                      <button
                        key={pe.id}
                        type="button"
                        title={pe.label}
                        onClick={() => {
                          onPick(key);
                          onClose();
                        }}
                        className={`h-12 rounded-2xl flex items-center justify-center transition-all hover:scale-108 cursor-pointer border ${
                          active
                            ? "bg-[#C8FF00]/24 border-[#C8FF00] shadow-[0_0_14px_rgba(200,255,0,0.35)]"
                            : "bg-black/35 border-white/[0.07] hover:bg-white/[0.1] hover:border-[#C8FF00]/45"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pe.src}
                          alt={pe.fallback}
                          loading="lazy"
                          decoding="async"
                          className="w-9 h-9 object-contain"
                        />
                      </button>
                    );
                  })}
                </div>
              )
            ) : list.length === 0 ? (
              <div className="py-8 text-center text-xs text-white/45">
                Ничего не найдено
              </div>
            ) : (
              <div className="grid grid-cols-6 sm:grid-cols-7 gap-1.5">
                {list.map((rx) => {
                  const active = selectedEmojis.includes(rx.emoji);
                  return (
                    <button
                      key={rx.id}
                      type="button"
                      title={rx.label}
                      onClick={() => {
                        onPick(rx.emoji);
                        onClose();
                      }}
                      className={`h-11 rounded-xl text-xl flex items-center justify-center transition-all hover:scale-110 cursor-pointer border ${
                        active
                          ? "bg-[#C8FF00]/22 border-[#C8FF00] shadow-[0_0_14px_rgba(200,255,0,0.3)]"
                          : "bg-white/[0.03] border-transparent hover:bg-white/[0.09] hover:border-white/15"
                      }`}
                    >
                      <AnimatedEmoji emoji={rx.emoji} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export function PhotoPreviewModal({
  file,
  initialCaption = "",
  sending,
  onCancel,
  onSend,
}: {
  file: File;
  initialCaption?: string;
  sending: boolean;
  onCancel: () => void;
  onSend: (caption: string) => Promise<void>;
}) {
  const [caption, setCaption] = useState(initialCaption);
  const previewUrl = useMemo(() => URL.createObjectURL(file), [file]);

  useEffect(() => {
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    await onSend(caption.trim());
  }

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        onClick={onCancel}
      >
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in"
        >
          <div className="px-5 py-3.5 border-b border-white/[0.09] flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-white">Отправить фото</div>
              <div className="text-[11px] text-white/45 font-mono">
                {file.name} · {formatBytes(file.size)}
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-white/60 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 bg-[#06090e] flex items-center justify-center max-h-[55vh] overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={file.name}
              className="max-h-[50vh] max-w-full rounded-2xl object-contain"
            />
          </div>

          <div className="p-4 flex items-center gap-2 border-t border-white/[0.09]">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Добавить подпись..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/75 text-sm text-white placeholder:text-white/30 outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2.5 rounded-xl mc-neon-lime-btn disabled:opacity-50 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              {sending ? "..." : "Отправить"}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}

/**
 * Channel «Комментарии» button: bright Neon Lime text on the SAME Liquid Glass background as the post.
 */
export function ChannelCommentsButton({
  count,
  onClick,
  compact = false,
}: {
  count: number;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`w-full ${
        compact
          ? "px-3.5 py-2 rounded-2xl mt-1.5 mc-liquid-post"
          : "px-4 py-2.5 border-t border-white/[0.09] bg-transparent hover:bg-white/[0.045]"
      } text-[#C8FF00] hover:text-[#DCFF4D] flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer`}
    >
      <span className="inline-flex items-center gap-2">
        <MessageCircle className="w-3.5 h-3.5 text-[#C8FF00]" />
        <span>Комментарии</span>
        {count > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#C8FF00]/14 border border-[#C8FF00]/30 text-[#C8FF00] text-[10px] font-mono font-bold tabular-nums">
            {count}
          </span>
        )}
      </span>
      <ChevronRight className="w-4 h-4 text-[#C8FF00]/70" />
    </button>
  );
}

export function StickerOrGifMessage({
  msg,
  isOutgoing,
  isChannel,
  isGroup,
  onOpenGif,
  onComments,
}: {
  msg: MessageDTO;
  isOutgoing: boolean;
  isChannel: boolean;
  isGroup: boolean;
  onOpenGif: (url: string, name: string) => void;
  onComments: () => void;
}) {
  const url = withSessionUrl(msg.attachmentUrl) ?? "";
  const isSticker = msg.kind === "sticker";

  if (isSticker) {
    const meta = getStickerMetaByUrl(msg.attachmentUrl);
    return (
      <div className="mc-message-bubble relative inline-flex flex-col items-start">
        {msg.forwardedFromName && (
          <div className="mb-1 px-2.5 py-0.5 rounded-full mc-liquid-pill text-[10px] text-white/80 inline-flex items-center gap-1">
            <Forward className="w-3 h-3" />
            <span>Переслано от </span>
            <StyledName text={msg.forwardedFromName} />
          </div>
        )}
        {!isOutgoing && isGroup && msg.sender && (
          <span
            style={{ color: msg.sender.avatarColor }}
            className="self-start text-[11px] font-semibold mb-1 px-1"
          >
            <StyledName
              text={msg.sender.displayName}
              font={msg.sender.nameFont}
              color={msg.sender.nameColor}
              isPremium={msg.sender.isPremium}
              isBot={msg.sender.isBot}
            />
          </span>
        )}
        <div className="relative p-1">
          {url ? (
            <AnimatedStickerStage
              sticker={meta}
              url={url}
              alt={meta?.title || msg.content || "Анимированный стикер"}
              size="chat"
            />
          ) : (
            <span className="text-7xl select-none">{msg.content}</span>
          )}
          <span className="absolute bottom-1 right-1 z-20 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-white text-[10px] font-mono tabular-nums inline-flex items-center gap-1">
            {isChannel && (
              <span className="inline-flex items-center gap-0.5">
                <Eye className="w-2.5 h-2.5" />
                {formatViews(msg.viewsCount)}
              </span>
            )}
            {formatTime(msg.createdAt)}
            {isOutgoing && <CheckCheck className="w-3 h-3 text-[#C8FF00]" />}
          </span>
        </div>
        {isChannel && (
          <div className="w-52">
            <ChannelCommentsButton count={msg.commentsCount} onClick={onComments} compact />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mc-message-bubble rounded-2xl overflow-hidden mc-liquid-post w-fit max-w-full">
      {(msg.forwardedFromName || (!isOutgoing && isGroup && msg.sender)) && (
        <div className="px-3 py-1.5 text-[11px] flex items-center gap-1.5 text-white/80">
          {msg.forwardedFromName ? (
            <>
              <Forward className="w-3 h-3 opacity-75 shrink-0" />
              <span className="truncate font-medium">
                Переслано от <StyledName text={msg.forwardedFromName} />
              </span>
            </>
          ) : (
            <span
              style={{ color: msg.sender?.avatarColor }}
              className="font-semibold truncate"
            >
              <StyledName
                text={msg.sender?.displayName}
                font={msg.sender?.nameFont}
                color={msg.sender?.nameColor}
                isPremium={msg.sender?.isPremium}
                isBot={msg.sender?.isBot}
              />
            </span>
          )}
        </div>
      )}
      <div className="relative leading-none">
        <button
          type="button"
          data-message-photo
          onClick={() => onOpenGif(url, msg.attachmentName ?? "meme.gif")}
          className="block cursor-zoom-in p-0 border-0 bg-transparent leading-none"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={msg.attachmentName ?? "GIF-мем"}
            loading="lazy"
            decoding="async"
            className="block max-w-[min(340px,78vw)] max-h-[380px] object-contain"
          />
        </button>
        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[9px] font-bold text-white">
          GIF
        </span>
        <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/62 backdrop-blur-md text-white text-[10px] font-mono tabular-nums inline-flex items-center gap-1.5">
          {isChannel && (
            <span className="inline-flex items-center gap-1 text-white/90">
              <Eye className="w-3 h-3" />
              {formatViews(msg.viewsCount)}
            </span>
          )}
          <span>{formatTime(msg.createdAt)}</span>
          {isOutgoing && <CheckCheck className="w-3 h-3 text-[#C8FF00]" />}
        </div>
      </div>
      {isChannel && (
        <ChannelCommentsButton count={msg.commentsCount} onClick={onComments} />
      )}
    </div>
  );
}
