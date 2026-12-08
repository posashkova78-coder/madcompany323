"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Clock,
  ImagePlus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { ModalPortal } from "@/components/StyledText";
import { apiFetch, compressImage, withSessionUrl } from "@/lib/client-utils";
import { PREMIUM_EMOJIS } from "@/lib/premium-emojis";
import {
  formatDateToGiveawayLabel,
  formatGiveawayDateInput,
  parseStrictGiveawayDate,
  stripFormattingTags,
} from "@/lib/text-format";
import type { ScheduledPostDTO } from "@/lib/types";

export function ScheduledPostModal({
  conversationId,
  initialContent = "",
  initialTab = "create",
  isPremium = false,
  onClose,
  onCreated,
  onPublishedNow,
  onCountChange,
  onToast,
}: {
  conversationId: string;
  initialContent?: string;
  initialTab?: "create" | "list";
  isPremium?: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
  onPublishedNow: () => Promise<void>;
  onCountChange?: (count: number) => void;
  onToast: (msg: string) => void;
}) {
  const defaultTime = () => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    return formatDateToGiveawayLabel(d);
  };

  const [tab, setTab] = useState<"create" | "list">(initialTab);
  const [content, setContent] = useState(initialContent);
  const [scheduledAtText, setScheduledAtText] = useState(defaultTime);
  const [attachment, setAttachment] = useState<{
    url: string;
    name: string;
    mime: string;
    size: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [posts, setPosts] = useState<ScheduledPostDTO[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await apiFetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/scheduled`
      );
      if (res.ok) {
        const data = await res.json();
        const list: ScheduledPostDTO[] = data.posts ?? [];
        setPosts(list);
        onCountChange?.(list.length);
      }
    } finally {
      setLoadingList(false);
    }
  }, [conversationId, onCountChange]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadList(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [loadList, onClose]);

  function applyPreset(offsetMinutes: number | "tomorrow12") {
    if (offsetMinutes === "tomorrow12") {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(12, 0, 0, 0);
      setScheduledAtText(formatDateToGiveawayLabel(d));
    } else {
      const d = new Date(Date.now() + offsetMinutes * 60_000);
      setScheduledAtText(formatDateToGiveawayLabel(d));
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const prepared = await compressImage(file, {
        maxDimension: 1600,
        quality: 0.88,
        maxRawBytes: 2.4 * 1024 * 1024,
      });
      const fd = new FormData();
      fd.append("file", prepared);
      const res = await apiFetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        setError(data?.error ?? "Не удалось загрузить фото");
        return;
      }
      setAttachment({
        url: data.url,
        name: data.filename ?? "photo.jpg",
        mime: data.mimeType ?? "image/jpeg",
        size: Number(data.sizeBytes ?? 0),
      });
    } catch {
      setError("Ошибка при загрузке фото");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || uploading) return;
    setError(null);

    if (!content.trim() && !attachment) {
      setError("Введите текст поста или добавьте фотографию");
      return;
    }

    const tzOffset = new Date().getTimezoneOffset();
    const parsed = parseStrictGiveawayDate(scheduledAtText, tzOffset);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (parsed.date.getTime() <= Date.now() + 10_000) {
      setError("Время публикации должно быть в будущем");
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/scheduled`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: attachment ? "image" : "text",
            content: content.trim(),
            attachmentUrl: attachment?.url ?? null,
            attachmentName: attachment?.name ?? null,
            attachmentMime: attachment?.mime ?? null,
            attachmentSize: attachment?.size ?? null,
            scheduledAtText: parsed.label,
            tzOffsetMinutes: tzOffset,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Не удалось запланировать пост");
        return;
      }
      onToast(`Пост запланирован на ${parsed.label}`);
      setContent("");
      setAttachment(null);
      await onCreated();
      onClose();
    } catch {
      setError("Ошибка сети");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishNow(postId: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch(
        `/api/conversations/${encodeURIComponent(
          conversationId
        )}/scheduled/${encodeURIComponent(postId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "publish_now" }),
        }
      );
      if (res.ok) {
        onToast("Пост опубликован в канале!");
        await loadList();
        await onPublishedNow();
      } else {
        const d = await res.json().catch(() => ({}));
        onToast(d?.error ?? "Не удалось опубликовать");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(postId: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch(
        `/api/conversations/${encodeURIComponent(
          conversationId
        )}/scheduled/${encodeURIComponent(postId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setPosts((prev) => {
          const next = prev.filter((p) => p.id !== postId);
          onCountChange?.(next.length);
          return next;
        });
        onToast("Отложенный пост удалён");
      }
    } finally {
      setBusy(false);
    }
  }

  const previewUrl = withSessionUrl(attachment?.url);

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl mc-liquid-modal overflow-hidden mc-animate-in max-h-[88vh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-white/[0.09] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#38BDF8]/18 border border-[#38BDF8]/35 text-[#38BDF8] flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="mc-font-display text-sm font-semibold text-white">
                  Посты на таймер
                </h3>
                <p className="text-[11px] text-white/45">
                  Автоматическая публикация по расписанию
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

          <div className="px-5 pt-3 shrink-0">
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/45 border border-white/[0.08] gap-1">
              <button
                type="button"
                onClick={() => setTab("create")}
                className={`py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                  tab === "create"
                    ? "bg-[#C8FF00] text-[#0A0C0F]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                Запланировать
              </button>
              <button
                type="button"
                onClick={() => setTab("list")}
                className={`py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                  tab === "list"
                    ? "bg-[#C8FF00] text-[#0A0C0F]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                В очереди ({posts.length})
              </button>
            </div>
          </div>

          <div className="p-5 overflow-y-auto mc-scroll flex-1">
            {tab === "create" ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1.5">
                    Текст публикации
                  </label>
                  <textarea
                    rows={4}
                    maxLength={6000}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Напишите текст будущего поста в канал..."
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/75 text-sm text-white placeholder:text-white/30 outline-none resize-none"
                  />
                  {isPremium && (
                    <div className="mt-2 flex items-center gap-1 overflow-x-auto mc-format-scroll pb-0.5">
                      <span className="text-[10px] text-[#C8FF00] font-semibold mr-1 shrink-0">
                        PRO эмодзи:
                      </span>
                      {PREMIUM_EMOJIS.slice(0, 12).map((pe) => (
                        <button
                          key={pe.id}
                          type="button"
                          onClick={() => setContent((prev) => `${prev}[pe:${pe.id}]`)}
                          title={pe.label}
                          className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={pe.src}
                            alt={pe.fallback}
                            loading="lazy"
                            decoding="async"
                            className="w-5 h-5 object-contain"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1.5">
                    Фотография (необязательно)
                  </label>
                  {previewUrl ? (
                    <div className="relative rounded-2xl overflow-hidden border border-white/12 bg-black/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt="Фото поста"
                        className="w-full h-36 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setAttachment(null)}
                        className="absolute top-2 right-2 p-1.5 rounded-xl bg-black/70 hover:bg-[#FF4D5E] text-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                      className="w-full py-3 rounded-2xl border border-dashed border-white/20 hover:border-[#C8FF00]/60 bg-white/[0.03] hover:bg-[#C8FF00]/[0.05] inline-flex items-center justify-center gap-2 text-xs text-white/65 hover:text-[#C8FF00] transition-all cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>{uploading ? "Загрузка..." : "Прикрепить фото"}</span>
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1.5">
                    Дата и время публикации
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={16}
                    value={scheduledAtText}
                    onChange={(e) =>
                      setScheduledAtText(formatGiveawayDateInput(e.target.value))
                    }
                    placeholder="15:00 08.12.2026"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-[#C8FF00]/35 focus:border-[#C8FF00] text-sm font-mono text-[#C8FF00] placeholder:text-white/30 outline-none tabular-nums"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => applyPreset(15)}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/80 cursor-pointer"
                    >
                      +15 мин
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(60)}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/80 cursor-pointer"
                    >
                      +1 час
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(180)}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/80 cursor-pointer"
                    >
                      +3 часа
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("tomorrow12")}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/80 cursor-pointer"
                    >
                      Завтра 12:00
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/12 border border-[#FF4D5E]/35 rounded-xl px-3.5 py-2.5">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || uploading}
                  className="w-full py-3.5 rounded-2xl mc-neon-lime-btn disabled:opacity-50 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CalendarClock className="w-4 h-4" />
                  {busy ? "Сохранение..." : "Поставить на таймер"}
                </button>
              </form>
            ) : loadingList ? (
              <div className="py-10 text-center text-xs text-white/45">Загрузка...</div>
            ) : posts.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Clock className="w-8 h-8 text-white/20 mx-auto" />
                <p className="text-xs text-white/50">Отложенных постов пока нет</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {posts.map((p) => {
                  const thumb = withSessionUrl(p.attachmentUrl);
                  return (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.09] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="inline-flex items-center gap-1.5 text-[#C8FF00] font-semibold">
                          <CalendarClock className="w-3.5 h-3.5" />
                          {p.scheduledAtLabel}
                        </span>
                        <span className="text-white/40">в очереди</span>
                      </div>
                      {thumb && p.kind === "image" && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt="Превью"
                          className="w-full max-h-36 object-cover rounded-xl"
                        />
                      )}
                      {p.content && (
                        <p className="text-xs text-white/85 line-clamp-3 whitespace-pre-wrap">
                          {stripFormattingTags(p.content, true)}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(p.id)}
                          className="px-3 py-1.5 rounded-xl bg-[#FF4D5E]/12 hover:bg-[#FF4D5E]/22 text-[#FF8591] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Отменить
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePublishNow(p.id)}
                          className="px-3 py-1.5 rounded-xl mc-neon-lime-btn text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          Опубликовать сейчас
                        </button>
                      </div>
                    </div>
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
