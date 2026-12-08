"use client";

import type { ChatTheme, FontStyle, UserStatus } from "@/lib/types";

const SESSION_KEY = "mc_madcompany_session_token";
const WINDOW_NAME_PREFIX = "mc_madcompany_sess:";
const DEVICE_STORAGE_KEY = "mc_madcompany_device_id";
const DEVICE_COOKIE_KEY = "mc_device_id";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const THEME_STORAGE_KEY = "mc_madcompany_chat_theme";
export const FONT_STORAGE_KEY = "mc_madcompany_chat_font";
export const PENDING_JOIN_KEY = "mc_madcompany_pending_join";

export const VALID_THEMES: ChatTheme[] = [
  "obsidian",
  "lime-glow",
  "aurora",
  "cyber-grid",
  "deep-space",
];

export const VALID_FONTS: FontStyle[] = ["system", "apple", "android"];

export const FONT_FAMILY_MAP: Record<FontStyle, string> = {
  system: "var(--font-inter), Inter, ui-sans-serif, sans-serif",
  apple:
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", var(--font-manrope), Manrope, sans-serif',
  android: 'var(--font-roboto), Roboto, "Noto Sans", sans-serif',
};

export const QUICK_COMPOSER_EMOJIS = [
  "😀", "😁", "😂", "🤣", "😊", "😉", "😎", "🤩",
  "🤔", "🫡", "🤝", "👍", "👎", "👏", "🙌", "🔥",
  "⚡", "✨", "💎", "🚀", "🎯", "🖤", "❤️", "💚",
  "🎉", "📞", "🎙️", "📸", "🔐", "👀", "☕", "💻",
];

export const QUICK_REACTION_EMOJIS = ["👍", "❤️", "🔥", "😂", "⚡", "👏"];

declare global {
  interface Window {
    __mcSessionToken?: string | null;
    webkitAudioContext?: typeof AudioContext;
  }
}

let cachedToken: string | null = null;
let cachedDeviceId: string | null = null;
let sharedAudioCtx: AudioContext | null = null;

function setWindowNameToken(token: string | null) {
  try {
    if (token) {
      window.name = `${WINDOW_NAME_PREFIX}${token}`;
    } else if (typeof window.name === "string" && window.name.startsWith(WINDOW_NAME_PREFIX)) {
      window.name = "";
    }
  } catch {
    // ignore
  }
}

export function getSessionToken(): string | null {
  if (typeof window === "undefined") return null;
  const winTok = window.__mcSessionToken;
  if (winTok && winTok.length >= 16) {
    cachedToken = winTok;
    return winTok;
  }
  if (cachedToken && cachedToken.length >= 16) return cachedToken;

  try {
    const ls = window.localStorage.getItem(SESSION_KEY)?.trim();
    if (ls && ls.length >= 16) {
      cachedToken = ls;
      window.__mcSessionToken = ls;
      return ls;
    }
  } catch {
    // ignore
  }
  try {
    const ss = window.sessionStorage.getItem(SESSION_KEY)?.trim();
    if (ss && ss.length >= 16) {
      cachedToken = ss;
      window.__mcSessionToken = ss;
      return ss;
    }
  } catch {
    // ignore
  }
  try {
    if (typeof window.name === "string" && window.name.startsWith(WINDOW_NAME_PREFIX)) {
      const wn = window.name.slice(WINDOW_NAME_PREFIX.length).trim();
      if (wn.length >= 16) {
        cachedToken = wn;
        window.__mcSessionToken = wn;
        return wn;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function setSessionToken(token: string | null | undefined): void {
  const clean = token?.trim();
  if (!clean || clean.length < 16 || typeof window === "undefined") return;
  cachedToken = clean;
  window.__mcSessionToken = clean;
  setWindowNameToken(clean);
  try {
    window.localStorage.setItem(SESSION_KEY, clean);
  } catch {
    // ignore
  }
  try {
    window.sessionStorage.setItem(SESSION_KEY, clean);
  } catch {
    // ignore
  }
}

export function clearSessionToken(): void {
  cachedToken = null;
  if (typeof window === "undefined") return;
  window.__mcSessionToken = null;
  setWindowNameToken(null);
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

function isPublicAuthPath(url: string): boolean {
  return (
    url.startsWith("/api/auth/register") ||
    url.startsWith("/api/auth/login") ||
    url.startsWith("/api/auth/status") ||
    url.startsWith("/api/health")
  );
}

export function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers ?? undefined);
  const token = getSessionToken();
  let finalUrl = url;
  if (token && !isPublicAuthPath(url)) {
    headers.set("x-mc-session", token);
    if (url.startsWith("/api/") && !/[?&]st=/.test(url)) {
      const sep = url.includes("?") ? "&" : "?";
      finalUrl = `${url}${sep}st=${encodeURIComponent(token)}`;
    }
  }
  return fetch(finalUrl, {
    ...init,
    headers,
    credentials: "include",
    cache: init.cache ?? "no-store",
  });
}

export function withSessionUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!url.startsWith("/api/uploads/")) return url;
  const token = getSessionToken();
  if (!token || /[?&]st=/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}st=${encodeURIComponent(token)}`;
}

export function getDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId;
  let id: string | null = null;
  try {
    id = window.localStorage.getItem(DEVICE_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (!id || !UUID_RE.test(id)) {
    try {
      const entry = document.cookie
        .split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith(`${DEVICE_COOKIE_KEY}=`));
      const val = entry ? decodeURIComponent(entry.slice(DEVICE_COOKIE_KEY.length + 1)) : null;
      if (val && UUID_RE.test(val)) id = val;
    } catch {
      // ignore
    }
  }
  if (!id || !UUID_RE.test(id)) {
    try {
      id = window.sessionStorage.getItem(DEVICE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  if (!id || !UUID_RE.test(id)) {
    id = window.crypto.randomUUID();
  }
  cachedDeviceId = id;
  try {
    window.localStorage.setItem(DEVICE_STORAGE_KEY, id);
  } catch {
    // ignore
  }
  try {
    window.sessionStorage.setItem(DEVICE_STORAGE_KEY, id);
  } catch {
    // ignore
  }
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${DEVICE_COOKIE_KEY}=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  } catch {
    // ignore
  }
  return id;
}

export function formatAccountCodeInput(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!cleaned) return "";
  let body = cleaned;
  if (cleaned.startsWith("MC")) {
    body = cleaned.slice(2, 14);
  } else {
    if (cleaned.length === 1 && cleaned === "M") return "M";
    body = cleaned.slice(0, 12);
  }
  const chunks: string[] = [];
  for (let i = 0; i < body.length; i += 4) {
    chunks.push(body.slice(i, i + 4));
  }
  return chunks.length === 0 ? "MC-" : `MC-${chunks.join("-")}`;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatChatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return formatTime(iso);
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return "Вчера";
  }
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
}

export function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return "Сегодня";
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return "Вчера";
  }
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

export function formatFullDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "0 Б";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

export function formatPresence(
  lastSeenAt: string,
  status: UserStatus,
  isOnline?: boolean
): string {
  if (status === "online") return "в сети";
  if (status === "away") return "отошёл(ла)";
  if (status === "busy") return "не беспокоить";
  if (isOnline) return "в сети";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(lastSeenAt).getTime()) / 1000));
  if (diffSec < 60) return "был(а) только что";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `был(а) ${diffMin} мин назад`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `был(а) ${diffHr} ч назад`;
  return `был(а) ${new Date(lastSeenAt).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
  })}`;
}

export function pluralMembers(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} участник`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} участника`;
  return `${n} участников`;
}

export function pluralSubscribers(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} подписчик`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} подписчика`;
  return `${n} подписчиков`;
}

export function pluralVotes(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} голос`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} голоса`;
  return `${n} голосов`;
}

export function pluralComments(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} комментарий`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} комментария`;
  return `${n} комментариев`;
}

export function formatViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.max(0, n));
}

export function playTone(
  freqs: number[],
  duration = 0.14,
  gainVal = 0.045,
  type: OscillatorType = "sine"
): void {
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtor();
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    const now = sharedAudioCtx.currentTime;
    freqs.forEach((f, idx) => {
      if (!sharedAudioCtx) return;
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, now + idx * 0.07);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + idx * 0.07 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + duration);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + duration + 0.02);
    });
  } catch {
    // ignore audio autoplay restrictions
  }
}

export function playCallConnect(): void {
  playTone([440, 554.37, 659.25], 0.16, 0.04, "triangle");
}

export function playCallEnd(): void {
  playTone([420, 310], 0.16, 0.035, "sine");
}

export function playMessageIncoming(): void {
  playTone([587.33, 880], 0.12, 0.03, "sine");
}

export function playRingBeep(): void {
  playTone([523.25, 659.25], 0.25, 0.035, "sine");
}

export async function compressImage(
  file: File,
  opts: { maxDimension?: number; quality?: number; maxRawBytes?: number } = {}
): Promise<File> {
  const maxDimension = opts.maxDimension ?? 1800;
  const quality = opts.quality ?? 0.88;
  const maxRawBytes = opts.maxRawBytes ?? 2.8 * 1024 * 1024;

  const mime = (file.type || "").toLowerCase();
  if (mime === "image/gif" || mime === "image/svg+xml" || !mime.startsWith("image/")) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const { width, height } = img;
      if (width <= maxDimension && height <= maxDimension && file.size <= maxRawBytes) {
        resolve(file);
        return;
      }
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const outType = mime === "image/png" && file.size < 1.5 * 1024 * 1024 ? "image/png" : "image/jpeg";
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const ext = outType === "image/png" ? ".png" : ".jpg";
          const base = file.name.replace(/\.[^.]+$/, "") || "photo";
          resolve(new File([blob], `${base}${ext}`, { type: outType }));
        },
        outType,
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export function clearPendingJoin(): void {
  try {
    window.sessionStorage.removeItem(PENDING_JOIN_KEY);
  } catch {
    // ignore
  }
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.has("join")) {
      u.searchParams.delete("join");
      window.history.replaceState({}, "", u.pathname + u.search + u.hash);
    }
  } catch {
    // ignore
  }
}

export function extractInviteSlug(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const matchUrl = trimmed.match(/[?&]join=([a-zA-Z0-9_-]{4,32})/);
  if (matchUrl?.[1]) return matchUrl[1].toLowerCase();
  if (/^[a-zA-Z0-9_-]{4,32}$/.test(trimmed)) return trimmed.toLowerCase();
  return null;
}
