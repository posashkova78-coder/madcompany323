"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Check,
  Gift,
  ImagePlus,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { Avatar } from "@/components/BrandAndAvatar";
import { RichText } from "@/components/RichTextAndComposer";
import { ModalPortal, StyledName } from "@/components/StyledText";
import { apiFetch, compressImage, withSessionUrl } from "@/lib/client-utils";
import {
  formatDateToGiveawayLabel,
  formatGiveawayDateInput,
  parseStrictGiveawayDate,
} from "@/lib/text-format";
import type { GiveawayDTO } from "@/lib/types";

function pluralWinners(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} победитель`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} победителя`;
  return `${n} победителей`;
}

export function GiveawayCard({
  giveaway,
  canManage,
  onParticipate,
  onFinalizeNow,
  onOpenImage,
  onOpenInviteSlug,
}: {
  giveaway: GiveawayDTO;
  canManage: boolean;
  onParticipate: () => Promise<void>;
  onFinalizeNow?: () => Promise<void>;
  onOpenImage?: (url: string, name: string) => void;
  onOpenInviteSlug?: (slug: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const imgSrc = withSessionUrl(giveaway.imageUrl);
  const isCompleted = giveaway.status === "completed";

  useEffect(() => {
    if (isCompleted) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [isCompleted]);

  const diffMs = new Date(giveaway.endsAt).getTime() - nowMs;
  const timeLeftLabel = isCompleted
    ? "Завершён"
    : diffMs <= 0
      ? "Подведение итогов..."
      : diffMs < 3600_000
        ? `Осталось ${Math.max(1, Math.ceil(diffMs / 60_000))} мин`
        : diffMs < 86_400_000
          ? `Осталось ${Math.floor(diffMs / 3600_000)} ч ${Math.floor(
              (diffMs % 3600_000) / 60_000
            )} мин`
          : `До ${giveaway.endsAtLabel}`;

  async function handleJoin() {
    if (busy || isCompleted) return;
    setBusy(true);
    try {
      await onParticipate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full space-y-3">
      {imgSrc && (
        <div className="-mx-3.5 -mt-2.5 mb-2 overflow-hidden bg-black/35 border-b border-white/[0.07]">
          <button
            type="button"
            data-message-photo
            onClick={(e) => {
              e.stopPropagation();
              onOpenImage?.(imgSrc, "giveaway.jpg");
            }}
            className="block w-full cursor-zoom-in p-0 border-0 bg-transparent"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imgSrc}
              alt="Фото розыгрыша"
              loading="lazy"
              decoding="async"
              className="w-full max-h-[380px] object-cover"
            />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#C8FF00]/15 border border-[#C8FF00]/40 text-[#C8FF00] text-[10px] font-bold uppercase tracking-wider">
          <Gift className="w-3 h-3" />
          Розыгрыш · {pluralWinners(giveaway.winnersCount)}
        </span>
        <span
          className={`text-[11px] font-mono tabular-nums ${
            isCompleted ? "text-white/45" : "text-[#22E58B]"
          }`}
        >
          {timeLeftLabel}
        </span>
      </div>

      <div className="text-[14px] text-white/95 leading-relaxed whitespace-pre-wrap break-words">
        <RichText
          text={giveaway.conditions}
          isOutgoing={false}
          onOpenInviteSlug={onOpenInviteSlug}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07] text-[11px] text-white/65">
        <span className="inline-flex items-center gap-1.5 font-mono">
          <CalendarClock className="w-3.5 h-3.5 text-[#C8FF00]" />
          Итоги: <strong className="text-white">{giveaway.endsAtLabel}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
          <Users className="w-3.5 h-3.5 text-[#38BDF8]" />
          {giveaway.participantsCount}
        </span>
      </div>

      {isCompleted ? (
        <div className="p-3.5 rounded-2xl bg-[#22E58B]/[0.08] border border-[#22E58B]/30 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#22E58B]">
            <Trophy className="w-4 h-4" />
            {giveaway.winners.length > 0
              ? `Победител${giveaway.winners.length === 1 ? "ь" : "и"} розыгрыша`
              : "Розыгрыш завершён без участников"}
          </div>
          {giveaway.winners.length > 0 && (
            <div className="space-y-1.5">
              {giveaway.winners.map((w, idx) => (
                <div
                  key={w.id}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-black/30"
                >
                  <span className="text-[11px] font-mono font-bold text-[#C8FF00] w-4">
                    {idx + 1}.
                  </span>
                  <Avatar
                    name={w.displayName}
                    src={w.avatarUrl}
                    color={w.avatarColor}
                    size="xs"
                  />
                  <StyledName
                    text={w.displayName}
                    font={w.nameFont}
                    color={w.nameColor}
                    isPremium={w.isPremium}
                    className="text-xs font-semibold text-white"
                  />
                  <span className="text-[11px] font-mono text-white/45 ml-auto">
                    @{w.username}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2 pt-0.5">
          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              void handleJoin();
            }}
            className={`w-full py-3.5 px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.985] disabled:opacity-60 ${
              giveaway.isParticipating
                ? "bg-[#C8FF00]/20 border-2 border-[#C8FF00] text-[#C8FF00] shadow-[0_0_24px_rgba(200,255,0,0.2)]"
                : "mc-neon-lime-btn"
            }`}
          >
            {busy ? (
              <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
            ) : giveaway.isParticipating ? (
              <>
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Вы участвуете ({giveaway.participantsCount})</span>
              </>
            ) : (
              <>
                <Gift className="w-4 h-4" />
                <span>
                  Участвовать
                  {giveaway.participantsCount > 0 ? ` (${giveaway.participantsCount})` : ""}
                </span>
              </>
            )}
          </button>

          {canManage && onFinalizeNow && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  void onFinalizeNow();
                }}
                className="text-[11px] text-white/45 hover:text-[#C8FF00] transition-colors cursor-pointer"
              >
                Подвести итоги досрочно →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function GiveawayModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (payload: {
    conditions: string;
    winnersCount: number;
    endsAtText: string;
    imageUrl: string | null;
    tzOffsetMinutes: number;
  }) => Promise<void>;
}) {
  const defaultFuture = () => {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    d.setMinutes(0, 0, 0);
    return formatDateToGiveawayLabel(d);
  };

  const [conditions, setConditions] = useState("");
  const [winnersCount, setWinnersCount] = useState("1");
  const [endsAtText, setEndsAtText] = useState(defaultFuture);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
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

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const compressed = await compressImage(file, {
        maxDimension: 1600,
        quality: 0.88,
        maxRawBytes: 2.2 * 1024 * 1024,
      });
      const fd = new FormData();
      fd.append("file", compressed);
      const res = await apiFetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        setError(data?.error ?? "Не удалось загрузить фото");
        return;
      }
      setImageUrl(data.url);
    } catch {
      setError("Ошибка сети при загрузке фото");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedConditions = conditions.trim();
    if (trimmedConditions.length < 3) {
      setError("Опишите условия розыгрыша (минимум 3 символа)");
      return;
    }

    const wNum = Number(winnersCount);
    if (!Number.isInteger(wNum) || wNum < 1 || wNum > 50) {
      setError("Укажите количество победителей от 1 до 50");
      return;
    }

    const tzOffset = new Date().getTimezoneOffset();
    const parsed = parseStrictGiveawayDate(endsAtText, tzOffset);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (parsed.date.getTime() <= Date.now() + 10_000) {
      setError("Дата и время итогов должны быть в будущем");
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        conditions: trimmedConditions,
        winnersCount: wNum,
        endsAtText: parsed.label,
        imageUrl,
        tzOffsetMinutes: tzOffset,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось опубликовать розыгрыш");
    } finally {
      setBusy(false);
    }
  }

  const previewUrl = withSessionUrl(imageUrl);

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
          <div className="px-6 py-4 border-b border-white/[0.09] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#C8FF00]/18 border border-[#C8FF00]/35 text-[#C8FF00] flex items-center justify-center">
                <Gift className="w-4 h-4" />
              </div>
              <div>
                <h3 className="mc-font-display text-sm font-semibold text-white">
                  Новый розыгрыш
                </h3>
                <p className="text-[11px] text-white/45">
                  Автоматический выбор среди подписчиков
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
            onSubmit={handleSubmit}
            className="p-6 space-y-4 max-h-[82vh] overflow-y-auto mc-scroll"
          >
            {/* 1. Photo upload */}
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1.5">
                Фотография розыгрыша
              </label>
              {previewUrl ? (
                <div className="relative rounded-2xl overflow-hidden border border-white/12 bg-black/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Обложка розыгрыша"
                    className="w-full h-44 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImageUrl(null)}
                    className="absolute top-2.5 right-2.5 p-2 rounded-xl bg-black/70 hover:bg-[#FF4D5E] text-white transition-colors cursor-pointer"
                    title="Удалить фото"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="w-full h-28 rounded-2xl border border-dashed border-white/20 hover:border-[#C8FF00]/60 bg-white/[0.03] hover:bg-[#C8FF00]/[0.05] flex flex-col items-center justify-center gap-1.5 text-xs text-white/60 hover:text-[#C8FF00] transition-all cursor-pointer"
                >
                  <ImagePlus className="w-6 h-6" />
                  <span>{uploading ? "Загрузка..." : "Загрузить фотографию"}</span>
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

            {/* 2. Conditions text */}
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1.5">
                Текст условий
              </label>
              <textarea
                rows={3}
                required
                maxLength={4000}
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                placeholder="Опишите приз и условия участия (подписка на канал проверяется автоматически)..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/75 text-sm text-white placeholder:text-white/30 outline-none resize-none"
              />
            </div>

            {/* 3. Winners count + 4. Strict date/time template */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1.5">
                  Количество победителей
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  required
                  value={winnersCount}
                  onChange={(e) => setWinnersCount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-white/[0.1] focus:border-[#C8FF00]/75 text-sm font-mono text-white outline-none tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-white/70 mb-1.5">
                  Дата и время итогов
                </label>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={16}
                  value={endsAtText}
                  onChange={(e) => setEndsAtText(formatGiveawayDateInput(e.target.value))}
                  placeholder="15:00 08.12.2026"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#131924] border border-[#C8FF00]/35 focus:border-[#C8FF00] text-sm font-mono text-[#C8FF00] placeholder:text-white/30 outline-none tabular-nums"
                />
                <p className="text-[10px] text-white/40 mt-1 font-mono">
                  Шаблон: 15:00 08.12.2026
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setEndsAtText(
                    formatDateToGiveawayLabel(new Date(Date.now() + 60 * 60_000))
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/75 cursor-pointer"
              >
                +1 час
              </button>
              <button
                type="button"
                onClick={() =>
                  setEndsAtText(
                    formatDateToGiveawayLabel(new Date(Date.now() + 24 * 3600_000))
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/75 cursor-pointer"
              >
                +24 часа
              </button>
              <button
                type="button"
                onClick={() =>
                  setEndsAtText(
                    formatDateToGiveawayLabel(new Date(Date.now() + 3 * 24 * 3600_000))
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-white/75 cursor-pointer"
              >
                +3 дня
              </button>
            </div>

            {error && (
              <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/12 border border-[#FF4D5E]/35 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || uploading}
              className="w-full py-3.5 rounded-2xl mc-neon-lime-btn disabled:opacity-50 text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Gift className="w-4 h-4" />
              {busy ? "Публикация..." : "Опубликовать розыгрыш"}
            </button>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
