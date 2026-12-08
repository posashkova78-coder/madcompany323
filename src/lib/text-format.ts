import {
  replacePremiumEmojisWithFallback,
  sanitizePremiumEmojis,
} from "@/lib/premium-emojis";
import type { NameFontStyle } from "@/lib/types";

const HTML_ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&#160;": " ",
};

export function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes("&")) return input;
  return input
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39|#160);/gi, (m) => HTML_ENTITY_MAP[m.toLowerCase()] ?? m)
    .replace(/&#(\d{1,6});/g, (_, dec) => {
      const code = Number(dec);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
    });
}

export interface StyledSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  spoiler?: boolean;
  font?: NameFontStyle;
}

function mapFontName(raw: string): NameFontStyle {
  const f = raw.trim().toLowerCase();
  if (f.includes("unbound") || f.includes("display") || f.includes("wide") || f.includes("mc")) {
    return "unbounded";
  }
  if (f.includes("mono") || f.includes("code") || f.includes("jetbrain")) {
    return "mono";
  }
  if (f.includes("apple") || f.includes("sf") || f.includes("manrope")) {
    return "apple";
  }
  if (f.includes("aurora") || f.includes("gradient")) {
    return "aurora";
  }
  if (f.includes("gold") || f.includes("vip")) {
    return "gold";
  }
  if (f.includes("serif") || f.includes("playfair")) {
    return "serif";
  }
  if (f.includes("oswald") || f.includes("condensed")) {
    return "oswald";
  }
  if (f.includes("script") || f.includes("pacifico")) {
    return "script";
  }
  if (f.includes("russo") || f.includes("cyber") || f.includes("bold")) {
    return "russo";
  }
  if (f.includes("neon") || f.includes("glow") || f.includes("lime")) {
    return "neon";
  }
  if (f.includes("italic")) {
    return "italic";
  }
  return "default";
}

/**
 * Safely parses custom font/style tags, BBCode, HTML-like tags, and Markdown wrappers
 * so nicknames, channel titles, menu labels, and "Избранное" items NEVER display raw tags/code.
 */
export function parseStyledName(raw: string | null | undefined): StyledSegment[] {
  if (!raw) return [];
  let text = decodeHtmlEntities(String(raw)).replace(/\u00a0/g, " ");

  // Strip leaked Tailwind/CSS class tokens like font-[family-name:var(--font-unbounded)]
  text = text.replace(/font-\[family-name:[^\]]+\]/gi, "").replace(/var\(--font-[a-z0-9-]+\)/gi, "");

  const segments: StyledSegment[] = [];
  const tokenRegex =
    /(\[font=([^\]]+)\]([\s\S]*?)\[\/font\]|\{font:([^}]+)\}([\s\S]*?)\{\/font\}|<font[^>]*>([\s\S]*?)<\/font>|<span[^>]*(?:data-font|class|style)=["']([^"']*)["'][^>]*>([\s\S]*?)<\/span>|<(strong|b)>([\s\S]*?)<\/\9>|<(em|i)>([\s\S]*?)<\/\11>|<u>([\s\S]*?)<\/u>|<code>([\s\S]*?)<\/code>|\[b\]([\s\S]*?)\[\/b\]|\[i\]([\s\S]*?)\[\/i\]|\[u\]([\s\S]*?)\[\/u\]|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|`([^`\n]+)`|\|\|([^|\n]+)\|\||\*([^*\n]+)\*)/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const plain = text.slice(lastIndex, match.index).replace(/<\/?[a-z][^>]*>/gi, "");
      if (plain) segments.push({ text: plain });
    }

    if (match[2] !== undefined && match[3] !== undefined) {
      segments.push({ text: stripFormattingTags(match[3]), font: mapFontName(match[2]) });
    } else if (match[4] !== undefined && match[5] !== undefined) {
      segments.push({ text: stripFormattingTags(match[5]), font: mapFontName(match[4]) });
    } else if (match[6] !== undefined) {
      const faceMatch = match[0].match(/(?:face|data-font|class)=["']?([^"'\s>]+)/i);
      segments.push({
        text: stripFormattingTags(match[6]),
        font: faceMatch?.[1] ? mapFontName(faceMatch[1]) : "unbounded",
      });
    } else if (match[7] !== undefined && match[8] !== undefined) {
      segments.push({ text: stripFormattingTags(match[8]), font: mapFontName(match[7]) });
    } else if (match[10] !== undefined) {
      segments.push({ text: stripFormattingTags(match[10]), bold: true });
    } else if (match[12] !== undefined) {
      segments.push({ text: stripFormattingTags(match[12]), italic: true });
    } else if (match[13] !== undefined) {
      segments.push({ text: stripFormattingTags(match[13]), underline: true });
    } else if (match[14] !== undefined) {
      segments.push({ text: stripFormattingTags(match[14]), code: true, font: "mono" });
    } else if (match[15] !== undefined) {
      segments.push({ text: stripFormattingTags(match[15]), bold: true });
    } else if (match[16] !== undefined) {
      segments.push({ text: stripFormattingTags(match[16]), italic: true });
    } else if (match[17] !== undefined) {
      segments.push({ text: stripFormattingTags(match[17]), underline: true });
    } else if (match[18] !== undefined) {
      segments.push({ text: match[18], bold: true });
    } else if (match[19] !== undefined) {
      segments.push({ text: match[19], underline: true });
    } else if (match[20] !== undefined) {
      segments.push({ text: match[20], strike: true });
    } else if (match[21] !== undefined) {
      segments.push({ text: match[21], code: true, font: "mono" });
    } else if (match[22] !== undefined) {
      segments.push({ text: match[22], spoiler: true });
    } else if (match[23] !== undefined) {
      segments.push({ text: match[23], italic: true });
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    const tail = text
      .slice(lastIndex)
      .replace(/<\/?(?:b|i|u|s|em|strong|code|span|font|blockquote|br|p|div)[^>]*>/gi, "")
      .replace(/\[\/?(?:font|b|i|u|s|color|size)(?:=[^\]]*)?\]/gi, "");
    if (tail) segments.push({ text: tail });
  }

  return segments.length > 0 ? segments : [{ text: text.trim() }];
}

/**
 * Strips all raw markdown, BBCode, custom font, and HTML tags for plain-text previews,
 * push notifications, initials, and titles.
 */
export function stripFormattingTags(raw: string | null | undefined, maskSpoilers = false): string {
  if (!raw) return "";
  let s = replacePremiumEmojisWithFallback(
    decodeHtmlEntities(String(raw)).replace(/\u00a0/g, " ")
  );
  s = s.replace(/font-\[family-name:[^\]]+\]/gi, "").replace(/var\(--font-[a-z0-9-]+\)/gi, "");
  s = s.replace(/<br\s*\/?>/gi, " ");
  s = s.replace(/<\/?(?:b|i|u|s|em|strong|code|span|font|blockquote|p|div|a)[^>]*>/gi, "");
  s = s.replace(/\[\/?(?:font|b|i|u|s|code|color|size|quote)(?:=[^\]]*)?\]/gi, "");
  s = s.replace(/\{\/?font(?::[^}]*)?\}/gi, "");
  if (maskSpoilers) {
    s = s.replace(/\|\|([^|\n]+)\|\|/g, "•••");
  } else {
    s = s.replace(/\|\|([^|\n]+)\|\|/g, "$1");
  }
  s = s
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/^>\s?/gm, "");
  return s.replace(/\s+/g, " ").trim();
}

export const PREMIUM_TEXT_COLORS: Array<{
  hex: string;
  name: string;
  glow: string;
}> = [
  { hex: "#C8FF00", name: "Неон-лайм", glow: "rgba(200,255,0,0.35)" },
  { hex: "#22E58B", name: "Мята", glow: "rgba(34,229,139,0.35)" },
  { hex: "#22D3EE", name: "Циан", glow: "rgba(34,211,238,0.35)" },
  { hex: "#38BDF8", name: "Небесный", glow: "rgba(56,189,248,0.35)" },
  { hex: "#818CF8", name: "Индиго", glow: "rgba(129,140,248,0.35)" },
  { hex: "#C084FC", name: "Фиолетовый", glow: "rgba(192,132,252,0.35)" },
  { hex: "#F472B6", name: "Розовый", glow: "rgba(244,114,182,0.35)" },
  { hex: "#FF4D5E", name: "Коралл", glow: "rgba(255,77,94,0.35)" },
  { hex: "#FB923C", name: "Апельсин", glow: "rgba(251,146,60,0.35)" },
  { hex: "#FACC15", name: "Золотой", glow: "rgba(250,204,21,0.35)" },
  { hex: "#FDE68A", name: "Шампань", glow: "rgba(253,230,138,0.3)" },
  { hex: "#E2E8F0", name: "Серебро", glow: "rgba(226,232,240,0.25)" },
];

export const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function hasColorTags(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return /\[color=#[0-9a-fA-F]{6}\][\s\S]*?\[\/color\]/i.test(raw);
}

/**
 * Strips [color=...]...[/color] wrappers (preserving inner text) for non-Premium users.
 */
export function stripColorTags(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\[color=[^\]]*\]/gi, "")
    .replace(/\[\/color\]/gi, "");
}

/**
 * Normalizes [color=...] tags so only strict #RRGGBB hex values pass through.
 */
export function sanitizeColorTags(raw: string, allowColors: boolean): string {
  if (!raw) return "";
  if (!allowColors) return stripColorTags(raw);
  const cleaned = raw.replace(
    /\[color=([^\]]*)\]([\s\S]*?)\[\/color\]/gi,
    (_, val: string, inner: string) => {
      const hex = val.trim().toUpperCase();
      return SAFE_HEX_COLOR_RE.test(hex) ? `[color=${hex}]${inner}[/color]` : inner;
    }
  );
  // Remove any leftover invalid opening tags
  return cleaned.replace(/\[color=([^\]]*)\]/gi, (full, val: string) =>
    SAFE_HEX_COLOR_RE.test(val.trim()) ? full : ""
  );
}

export function sanitizeRichMessageContent(
  raw: string,
  allowPremium: boolean
): string {
  return sanitizePremiumEmojis(sanitizeColorTags(raw, allowPremium), allowPremium);
}

export function normalizeNameColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toUpperCase();
  if (!clean) return null;
  return SAFE_HEX_COLOR_RE.test(clean) ? clean : null;
}

export const VALID_NAME_FONTS: NameFontStyle[] = [
  "default",
  "unbounded",
  "mono",
  "apple",
  "italic",
  "serif",
  "oswald",
  "script",
  "russo",
  "neon",
  "aurora",
  "gold",
];

export function isPremiumNameFont(font: NameFontStyle): boolean {
  return font !== "default";
}

export function normalizeNameFont(raw: unknown): NameFontStyle {
  if (typeof raw === "string" && VALID_NAME_FONTS.includes(raw as NameFontStyle)) {
    return raw as NameFontStyle;
  }
  return "default";
}

export function getNameFontClass(font?: NameFontStyle | null): string {
  switch (font) {
    case "unbounded":
      return "mc-font-display tracking-tight font-semibold";
    case "mono":
      return "font-mono tracking-tight font-semibold";
    case "apple":
      return "mc-font-apple font-semibold";
    case "italic":
      return "mc-font-serif italic font-semibold";
    case "serif":
      return "mc-font-serif font-bold tracking-wide";
    case "oswald":
      return "mc-font-oswald uppercase tracking-wider font-semibold";
    case "script":
      return "mc-font-script font-normal tracking-normal";
    case "russo":
      return "mc-font-russo tracking-wide font-normal";
    case "neon":
      return "mc-font-display mc-name-neon font-semibold";
    case "aurora":
      return "mc-font-display mc-name-aurora font-semibold";
    case "gold":
      return "mc-font-serif mc-name-gold font-bold";
    default:
      return "";
  }
}

export const NAME_FONT_CATALOG: Array<{
  id: NameFontStyle;
  label: string;
  premium: boolean;
}> = [
  { id: "default", label: "Обычный", premium: false },
  { id: "unbounded", label: "Unbounded", premium: true },
  { id: "russo", label: "Кибер", premium: true },
  { id: "oswald", label: "Oswald", premium: true },
  { id: "serif", label: "Классика", premium: true },
  { id: "italic", label: "Курсив", premium: true },
  { id: "script", label: "Каллиграф", premium: true },
  { id: "mono", label: "Моно", premium: true },
  { id: "apple", label: "SF Soft", premium: true },
  { id: "neon", label: "Неон-лайм", premium: true },
  { id: "aurora", label: "Аврора", premium: true },
  { id: "gold", label: "Золото", premium: true },
];

/**
 * Parses a strict giveaway date/time string formatted as "HH:MM DD.MM.YYYY"
 * Example: "15:00 08.12.2026"
 * @param tzOffsetMinutes Client's Date.prototype.getTimezoneOffset() (optional, defaults to UTC 0)
 */
export function parseStrictGiveawayDate(
  input: string,
  tzOffsetMinutes = 0
): { ok: true; date: Date; label: string } | { ok: false; error: string } {
  const trimmed = input.trim();
  const match = trimmed.match(/^(\d{2}):(\d{2}) (\d{2})\.(\d{2})\.(\d{4})$/);
  if (!match) {
    return {
      ok: false,
      error: "Введите дату и время строго по шаблону ЧЧ:ММ ДД.ММ.ГГГГ (пример: 15:00 08.12.2026)",
    };
  }

  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const dd = Number(match[3]);
  const mo = Number(match[4]);
  const yyyy = Number(match[5]);

  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { ok: false, error: "Некорректное время (часы 00–23, минуты 00–59)" };
  }
  if (mo < 1 || mo > 12 || dd < 1 || dd > 31 || yyyy < 2024 || yyyy > 2100) {
    return { ok: false, error: "Некорректная календарная дата" };
  }

  // Validate actual calendar day (e.g., reject 31.02.2026)
  const checkUtc = new Date(Date.UTC(yyyy, mo - 1, dd, hh, mm, 0, 0));
  if (
    checkUtc.getUTCFullYear() !== yyyy ||
    checkUtc.getUTCMonth() !== mo - 1 ||
    checkUtc.getUTCDate() !== dd
  ) {
    return { ok: false, error: "Такой даты не существует в календаре" };
  }

  // Convert client local wall-clock time to UTC using client's timezoneOffset (UTC - local in minutes)
  const safeOffset =
    Number.isFinite(tzOffsetMinutes) && Math.abs(tzOffsetMinutes) <= 840
      ? tzOffsetMinutes
      : 0;
  const actualUtcMs = checkUtc.getTime() + safeOffset * 60_000;
  const date = new Date(actualUtcMs);

  return { ok: true, date, label: trimmed };
}

/**
 * Helper input mask that formats typed digits into "HH:MM DD.MM.YYYY" cleanly.
 */
export function formatGiveawayDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 12);
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    if (i === 2) out += ":";
    else if (i === 4) out += " ";
    else if (i === 6 || i === 8) out += ".";
    out += digits[i];
  }
  return out;
}

/**
 * Formats a Date object as local "HH:MM DD.MM.YYYY"
 */
export function formatDateToGiveawayLabel(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())} ${pad(date.getDate())}.${pad(
    date.getMonth() + 1
  )}.${date.getFullYear()}`;
}
