"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronUp, Copy, Lock, Pause, Play, Sparkles } from "lucide-react";
import { formatDuration, playTone, withSessionUrl } from "@/lib/client-utils";

const DEFAULT_WAVEFORM = [
  24, 48, 72, 42, 86, 65, 38, 92, 58, 44, 78, 84,
  52, 34, 68, 90, 60, 40, 74, 54, 30, 62, 46, 26,
];

const VOICE_PLAY_EVENT = "mc:voice-play";

export function VoicePlayer({
  src,
  durationSec,
  waveform,
  isOutgoing,
  transcript,
  isPremium,
  onTranscribe,
  onRequirePremium,
  onCopyTranscript,
}: {
  src: string | null;
  durationSec: number;
  waveform: number[] | null;
  isOutgoing: boolean;
  transcript?: string | null;
  isPremium?: boolean;
  onTranscribe?: () => Promise<string | null>;
  onRequirePremium?: () => void;
  onCopyTranscript?: (text: string) => void;
}) {
  const playerId = useId();
  const bars = waveform && waveform.length > 0 ? waveform : DEFAULT_WAVEFORM;
  const fallbackSec = Math.max(1, durationSec || 8);

  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [realDuration, setRealDuration] = useState<number>(fallbackSec);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [playError, setPlayError] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [localTranscript, setLocalTranscript] = useState<string | null>(transcript ?? null);
  const [sttError, setSttError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const pendingSeekRatioRef = useRef<number | null>(null);
  const resolvedSrc = withSessionUrl(src);
  const effectiveTranscript = localTranscript ?? transcript ?? null;

  const stopPlayback = useCallback(() => {
    setPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Pause this player if another voice note starts playing
  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ id?: string }>).detail;
      if (detail?.id && detail.id !== playerId) {
        stopPlayback();
      }
    };
    window.addEventListener(VOICE_PLAY_EVENT, handler);
    return () => window.removeEventListener(VOICE_PLAY_EVENT, handler);
  }, [playerId, stopPlayback]);

  function startSimulated(from: number) {
    const start = from >= 0.99 ? 0 : from;
    setProgress(start);
    setPlaying(true);
    playTone([330, 440], 0.14, 0.022, "sine");
    const step = (120 * speed) / (fallbackSec * 1000);
    let current = start;
    timerRef.current = window.setInterval(() => {
      current += step;
      if (current >= 1) {
        stopPlayback();
        setProgress(0);
        setElapsed(0);
        return;
      }
      setProgress(current);
      setElapsed(Math.floor(current * fallbackSec));
    }, 120);
  }

  async function togglePlay() {
    setPlayError(null);
    if (playing) {
      stopPlayback();
      return;
    }
    window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: { id: playerId } }));

    if (!resolvedSrc) {
      startSimulated(progress);
      return;
    }

    try {
      let audio = audioRef.current;
      if (!audio || audio.src !== new URL(resolvedSrc, window.location.origin).toString()) {
        if (audio) audio.pause();
        audio = new Audio(resolvedSrc);
        audio.preload = "auto";
        audio.setAttribute("playsinline", "true");
        audio.addEventListener("loadedmetadata", () => {
          if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
            setRealDuration(Math.max(1, Math.round(audio.duration)));
            if (pendingSeekRatioRef.current !== null) {
              audio.currentTime = pendingSeekRatioRef.current * audio.duration;
              pendingSeekRatioRef.current = null;
            }
          }
        });
        audio.addEventListener("timeupdate", () => {
          if (!audio) return;
          const dur =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? audio.duration
              : fallbackSec;
          setProgress(Math.min(1, audio.currentTime / dur));
          setElapsed(Math.floor(audio.currentTime));
        });
        audio.addEventListener("pause", () => {
          setPlaying(false);
        });
        audio.addEventListener("ended", () => {
          setPlaying(false);
          setProgress(0);
          setElapsed(0);
        });
        audio.addEventListener("error", () => {
          setPlaying(false);
          setPlayError("Формат аудио не поддерживается устройством");
        });
        audioRef.current = audio;
      }
      audio.playbackRate = speed;
      if (pendingSeekRatioRef.current !== null) {
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : realDuration;
        if (dur > 0) {
          try {
            audio.currentTime = pendingSeekRatioRef.current * dur;
            pendingSeekRatioRef.current = null;
          } catch {
            // keep pendingSeekRatioRef until loadedmetadata
          }
        }
      }
      await audio.play();
      setPlaying(true);
    } catch (err) {
      setPlaying(false);
      const name = (err as { name?: string })?.name;
      if (name !== "AbortError") {
        setPlayError("Не удалось воспроизвести запись");
      }
    }
  }

  function cycleSpeed(e: React.MouseEvent) {
    e.stopPropagation();
    const next: 1 | 1.5 | 2 = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  }

  async function handleTranscribeClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (!isPremium) {
      onRequirePremium?.();
      return;
    }
    if (effectiveTranscript) {
      setShowTranscript((prev) => !prev);
      return;
    }
    if (!onTranscribe || transcribing) return;
    setTranscribing(true);
    setSttError(null);
    setShowTranscript(true);
    try {
      const result = await onTranscribe();
      if (result) {
        setLocalTranscript(result);
      }
    } catch (err) {
      setSttError(err instanceof Error ? err.message : "Не удалось распознать речь");
    } finally {
      setTranscribing(false);
    }
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  return (
    <div className="min-w-[212px] sm:min-w-[272px] max-w-[348px] py-0.5 select-none">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void togglePlay();
          }}
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer shadow ${
            isOutgoing
              ? "bg-[#0A0C0F] text-[#C8FF00]"
              : "bg-[#C8FF00] text-[#0A0C0F]"
          }`}
          aria-label={playing ? "Пауза" : "Воспроизвести"}
        >
          {playing ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div
            className="flex items-center gap-[3px] h-7 cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setProgress(ratio);
              setElapsed(Math.floor(ratio * realDuration));
              if (audioRef.current) {
                const dur =
                  Number.isFinite(audioRef.current.duration) &&
                  audioRef.current.duration > 0
                    ? audioRef.current.duration
                    : realDuration;
                try {
                  audioRef.current.currentTime = ratio * dur;
                  pendingSeekRatioRef.current = null;
                } catch {
                  pendingSeekRatioRef.current = ratio;
                }
              } else {
                pendingSeekRatioRef.current = ratio;
              }
            }}
          >
            {bars.map((val, idx) => {
              const barRatio = idx / bars.length;
              const active = barRatio <= progress && (playing || progress > 0);
              return (
                <span
                  key={idx}
                  style={{
                    height: `${Math.max(18, Math.min(100, val))}%`,
                    animationDelay: `${(idx % 6) * 0.12}s`,
                  }}
                  className={`flex-1 rounded-full transition-colors ${
                    playing ? "mc-wave-bar" : ""
                  } ${
                    isOutgoing
                      ? active
                        ? "bg-[#0A0C0F]"
                        : "bg-[#0A0C0F]/35"
                      : active
                        ? "bg-[#C8FF00]"
                        : "bg-white/30"
                  }`}
                />
              );
            })}
          </div>
          <div
            className={`flex items-center justify-between text-[10px] font-mono tabular-nums mt-0.5 ${
              isOutgoing ? "text-[#0A0C0F]/75" : "text-white/55"
            }`}
          >
            <span>
              {playing || elapsed > 0
                ? formatDuration(elapsed)
                : formatDuration(realDuration)}
            </span>
            {resolvedSrc ? (
              <button
                type="button"
                onClick={cycleSpeed}
                title="Скорость воспроизведения"
                className={`px-1.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                  isOutgoing
                    ? "bg-[#0A0C0F]/12 hover:bg-[#0A0C0F]/22 text-[#0A0C0F]"
                    : "bg-white/10 hover:bg-white/20 text-white/80"
                }`}
              >
                {speed}x
              </button>
            ) : (
              <span className="text-[10px] opacity-75">HD Audio</span>
            )}
          </div>
        </div>

        {/* Premium Voice-to-Text Button */}
        {onTranscribe && (
          <button
            type="button"
            disabled={transcribing}
            onClick={(e) => void handleTranscribeClick(e)}
            title={
              isPremium
                ? showTranscript && effectiveTranscript
                  ? "Свернуть текст"
                  : "Перевести голосовое в текст (Premium)"
                : "Доступно только с MC Premium"
            }
            aria-label="Перевести голосовое в текст"
            className={`h-8 px-2 rounded-xl text-[11px] font-bold inline-flex items-center gap-0.5 shrink-0 transition-all cursor-pointer active:scale-95 border ${
              isOutgoing
                ? "bg-[#0A0C0F]/15 hover:bg-[#0A0C0F]/25 border-[#0A0C0F]/25 text-[#0A0C0F]"
                : isPremium
                  ? "bg-[#C8FF00]/15 hover:bg-[#C8FF00]/25 border-[#C8FF00]/45 text-[#C8FF00]"
                  : "bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-white/60"
            }`}
          >
            {transcribing ? (
              <span
                className={`w-3.5 h-3.5 border-2 rounded-full animate-spin ${
                  isOutgoing
                    ? "border-[#0A0C0F]/30 border-t-[#0A0C0F]"
                    : "border-[#C8FF00]/30 border-t-[#C8FF00]"
                }`}
              />
            ) : showTranscript && effectiveTranscript ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <>
                <span>→A</span>
                {isPremium ? (
                  <Sparkles className="w-2.5 h-2.5" />
                ) : (
                  <Lock className="w-2.5 h-2.5 opacity-75" />
                )}
              </>
            )}
          </button>
        )}
      </div>

      {playError && (
        <div
          className={`mt-1.5 text-[10px] ${
            isOutgoing ? "text-[#0A0C0F]/80" : "text-[#FF9AA4]"
          }`}
        >
          {playError}
        </div>
      )}

      {/* Transcript area */}
      {showTranscript && (transcribing || effectiveTranscript || sttError) && (
        <div
          className={`mt-2 pt-2 border-t text-xs leading-relaxed select-text mc-animate-in ${
            isOutgoing
              ? "border-[#0A0C0F]/15 text-[#0A0C0F]/90"
              : "border-white/[0.09] text-white/90"
          }`}
        >
          {transcribing ? (
            <div className="flex items-center gap-2 opacity-75">
              <span>Распознаём речь...</span>
            </div>
          ) : sttError ? (
            <div
              className={`text-[11px] ${
                isOutgoing ? "text-[#0A0C0F]/80" : "text-[#FF9AA4]"
              }`}
            >
              {sttError}
            </div>
          ) : effectiveTranscript ? (
            <div className="flex items-start justify-between gap-2">
              <p className="whitespace-pre-wrap break-words flex-1">{effectiveTranscript}</p>
              {onCopyTranscript && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyTranscript(effectiveTranscript);
                  }}
                  title="Копировать расшифровку"
                  className={`p-1 rounded-lg shrink-0 cursor-pointer opacity-70 hover:opacity-100 ${
                    isOutgoing ? "hover:bg-[#0A0C0F]/10" : "hover:bg-white/10"
                  }`}
                >
                  <Copy className="w-3 h-3" />
                </button>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
