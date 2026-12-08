"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  CheckCircle2,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Avatar } from "@/components/BrandAndAvatar";
import { ModalPortal } from "@/components/StyledText";
import { pluralVotes } from "@/lib/client-utils";
import type { PollDTO } from "@/lib/types";

export function PollCard({
  poll,
  canClose,
  onVote,
}: {
  poll: PollDTO;
  canClose: boolean;
  onVote: (payload: { optionId?: string; retract?: boolean; close?: boolean }) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const hasVoted = poll.myVotes.length > 0;
  const showResults = hasVoted || poll.isClosed;
  const isQuiz = Boolean(poll.correctOptionId);

  async function act(payload: { optionId?: string; retract?: boolean; close?: boolean }) {
    if (busy) return;
    setBusy(true);
    try {
      await onVote(payload);
    } finally {
      setBusy(false);
    }
  }

  const headerLabel = [
    isQuiz ? "Викторина" : poll.isAnonymous ? "Анонимный опрос" : "Опрос",
    poll.allowMultiple ? "несколько ответов" : null,
    poll.isClosed ? "завершён" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="w-full min-w-[250px] sm:min-w-[300px] max-w-[380px] select-none">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#C8FF00]">
          {isQuiz ? (
            <Sparkles className="w-3 h-3 text-[#22E58B]" />
          ) : (
            <BarChart3 className="w-3 h-3" />
          )}
          <span className={isQuiz ? "text-[#22E58B]" : "text-[#C8FF00]"}>
            {headerLabel}
          </span>
        </span>
        {poll.isClosed && <Lock className="w-3 h-3 text-white/40" />}
      </div>

      <div className="text-[15px] font-semibold text-white leading-snug mb-3">
        {poll.question}
      </div>

      <div className="space-y-2">
        {poll.options.map((opt) => {
          const isMine = poll.myVotes.includes(opt.id);
          const isCorrect = isQuiz && showResults && opt.id === poll.correctOptionId;
          const isWrong = isQuiz && showResults && isMine && opt.id !== poll.correctOptionId;
          const barBg = isCorrect
            ? "bg-[#22E58B]/28"
            : isWrong
              ? "bg-[#FF4D5E]/28"
              : isMine
                ? "bg-[#C8FF00]/26"
                : "bg-white/[0.08]";
          const borderCls = isCorrect
            ? "border-[#22E58B]/60"
            : isWrong
              ? "border-[#FF4D5E]/60"
              : isMine
                ? "border-[#C8FF00]/60"
                : "border-white/[0.09] hover:border-white/25";
          const disabled = poll.isClosed || (isQuiz && hasVoted) || busy;

          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => void act({ optionId: opt.id })}
              className={`w-full relative overflow-hidden rounded-xl border ${borderCls} bg-[#0D1118]/80 px-3.5 py-2.5 text-left transition-all ${
                disabled ? "cursor-default" : "cursor-pointer active:scale-[0.99]"
              }`}
            >
              {showResults && (
                <div
                  style={{
                    width: `${Math.max(opt.votes > 0 ? 4 : 0, opt.percentage)}%`,
                  }}
                  className={`absolute inset-y-0 left-0 ${barBg} transition-all duration-500 ease-out`}
                />
              )}
              <div className="relative z-10 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isCorrect ? (
                    <CheckCircle2 className="w-4 h-4 text-[#22E58B] shrink-0" />
                  ) : isWrong ? (
                    <XCircle className="w-4 h-4 text-[#FF4D5E] shrink-0" />
                  ) : (
                    <span
                      className={`w-4 h-4 shrink-0 ${
                        poll.allowMultiple ? "rounded" : "rounded-full"
                      } border flex items-center justify-center ${
                        isMine
                          ? "bg-[#C8FF00] border-[#C8FF00] text-[#0A0C0F]"
                          : "border-white/30"
                      }`}
                    >
                      {isMine && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                  )}
                  <span className="text-xs sm:text-[13px] text-white font-medium break-words">
                    {opt.text}
                  </span>
                </div>

                {showResults && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!poll.isAnonymous && opt.voters.length > 0 && (
                      <div className="flex -space-x-1.5 mr-0.5">
                        {opt.voters.slice(0, 3).map((v) => (
                          <Avatar
                            key={v.id}
                            name={v.displayName}
                            src={v.avatarUrl}
                            color={v.avatarColor}
                            size="xs"
                            className="ring-1 ring-[#0D1118] scale-75"
                          />
                        ))}
                      </div>
                    )}
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums ${
                        isCorrect
                          ? "text-[#22E58B]"
                          : isWrong
                            ? "text-[#FF8591]"
                            : isMine
                              ? "text-[#C8FF00]"
                              : "text-white/70"
                      }`}
                    >
                      {opt.percentage}%
                    </span>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-3 pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2 text-[11px] text-white/45">
        <span className="tabular-nums">
          {poll.totalVotes === 0
            ? "Пока нет голосов"
            : poll.allowMultiple
              ? `${pluralVotes(poll.totalVotes)} · ${poll.totalVoters} чел.`
              : pluralVotes(poll.totalVoters)}
        </span>
        <div className="flex items-center gap-2.5">
          {hasVoted && !poll.isClosed && !isQuiz && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act({ retract: true })}
              className="text-white/55 hover:text-[#C8FF00] inline-flex items-center gap-1 transition-colors cursor-pointer"
              title="Отменить свой голос"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Отменить</span>
            </button>
          )}
          {canClose && !poll.isClosed && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act({ close: true })}
              className="text-white/45 hover:text-[#FF8591] transition-colors cursor-pointer"
            >
              Завершить
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function PollModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (payload: {
    question: string;
    options: string[];
    isAnonymous: boolean;
    allowMultiple: boolean;
    correctOptionIndex: number | null;
  }) => Promise<void>;
}) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [isQuiz, setIsQuiz] = useState(false);
  const [correctIdx, setCorrectIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    const cleaned = options.map((o) => o.trim()).filter(Boolean);
    if (!q) {
      setError("Введите вопрос опроса");
      return;
    }
    if (cleaned.length < 2) {
      setError("Добавьте минимум 2 варианта ответа");
      return;
    }
    let correctOptionIndex: number | null = null;
    if (isQuiz) {
      if (!options[correctIdx]?.trim()) {
        setError("Выберите заполненный правильный вариант для викторины");
        return;
      }
      let pos = 0;
      for (let i = 0; i < options.length; i++) {
        if (options[i].trim()) {
          if (i === correctIdx) {
            correctOptionIndex = pos;
            break;
          }
          pos++;
        }
      }
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        question: q,
        options: cleaned,
        isAnonymous,
        allowMultiple: !isQuiz && allowMultiple,
        correctOptionIndex,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить опрос");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#C8FF00]/15 text-[#C8FF00] flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="mc-font-display text-sm font-semibold text-white">
                {isQuiz ? "Новая викторина" : "Новый опрос"}
              </h3>
              <p className="text-[11px] text-white/45">До 10 вариантов ответа</p>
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto mc-scroll">
          <div>
            <label className="block text-xs text-white/65 mb-1.5">Вопрос</label>
            <input
              type="text"
              autoFocus
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Задайте вопрос..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#171C25] border border-white/[0.09] focus:border-[#C8FF00]/70 text-sm text-white placeholder:text-white/30 outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-white/65">Варианты ответа</label>
              {isQuiz && (
                <span className="text-[10px] text-[#22E58B]">Отметьте верный ответ</span>
              )}
            </div>
            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  {isQuiz && (
                    <button
                      type="button"
                      onClick={() => setCorrectIdx(idx)}
                      className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                        correctIdx === idx
                          ? "bg-[#22E58B] border-[#22E58B] text-[#0A0C0F]"
                          : "border-white/25 hover:border-[#22E58B]"
                      }`}
                      title="Правильный ответ"
                    >
                      {correctIdx === idx && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </button>
                  )}
                  <input
                    type="text"
                    maxLength={160}
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) =>
                        prev.map((v, i) => (i === idx ? e.target.value : v))
                      )
                    }
                    placeholder={`Вариант ${idx + 1}`}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#171C25] border border-white/[0.08] focus:border-[#C8FF00]/70 text-sm text-white placeholder:text-white/25 outline-none"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptions((prev) => prev.filter((_, i) => i !== idx));
                        if (correctIdx >= idx && correctIdx > 0) setCorrectIdx(correctIdx - 1);
                      }}
                      className="p-2 rounded-xl hover:bg-[#FF4D5E]/15 text-white/40 hover:text-[#FF7A87] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {options.length < 10 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, ""])}
                className="mt-2.5 w-full py-2 rounded-xl border border-dashed border-white/15 hover:border-[#C8FF00]/50 text-xs text-white/65 hover:text-[#C8FF00] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить вариант
              </button>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-white/[0.07]">
            <label className="flex items-center justify-between py-1.5 cursor-pointer">
              <span className="text-xs text-white/80">Анонимное голосование</span>
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="accent-[#C8FF00] w-4 h-4 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between py-1.5 cursor-pointer">
              <span className="text-xs text-white/80">Выбор нескольких ответов</span>
              <input
                type="checkbox"
                checked={allowMultiple && !isQuiz}
                disabled={isQuiz}
                onChange={(e) => setAllowMultiple(e.target.checked)}
                className="accent-[#C8FF00] w-4 h-4 cursor-pointer disabled:opacity-40"
              />
            </label>
            <label className="flex items-center justify-between py-1.5 cursor-pointer">
              <span className="text-xs text-white/80">Режим викторины</span>
              <input
                type="checkbox"
                checked={isQuiz}
                onChange={(e) => {
                  setIsQuiz(e.target.checked);
                  if (e.target.checked) setAllowMultiple(false);
                }}
                className="accent-[#22E58B] w-4 h-4 cursor-pointer"
              />
            </label>
          </div>

          {error && (
            <div className="text-xs text-[#FF8591] bg-[#FF4D5E]/10 border border-[#FF4D5E]/30 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl mc-neon-lime-btn disabled:opacity-50 text-sm font-bold transition-all cursor-pointer"
          >
            {busy ? "Создание..." : isQuiz ? "Отправить викторину" : "Создать опрос"}
          </button>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
