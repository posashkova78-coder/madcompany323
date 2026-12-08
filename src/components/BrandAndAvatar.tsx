"use client";

import { Bookmark, Bot, Megaphone } from "lucide-react";
import { withSessionUrl } from "@/lib/client-utils";
import { stripFormattingTags } from "@/lib/text-format";
import type { UserStatus } from "@/lib/types";

export function McLogo({ size = 36 }: { size?: number }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#D8FF3D] via-[#C8FF00] to-[#86E600] text-[#0A0C0F] shadow-[0_0_28px_rgba(200,255,0,0.35),inset_0_1px_1px_rgba(255,255,255,0.7)] shrink-0 select-none overflow-hidden"
      aria-label="MC: MadCompany"
    >
      <svg
        width={Math.round(size * 0.72)}
        height={Math.round(size * 0.72)}
        viewBox="0 0 32 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M2 22V6H6L10 14.2L14 6H18V22H14.6V12.4L11.1 19.4H8.9L5.4 12.4V22H2Z"
          fill="#0A0C0F"
        />
        <path
          d="M28.1 10.8C27.4 9.7 26.4 9.1 25.1 9.1C23.2 9.1 21.9 10.8 21.9 14C21.9 17.2 23.2 18.9 25.1 18.9C26.4 18.9 27.4 18.3 28.1 17.2L30.4 19.3C29.1 21.3 27.3 22.3 24.9 22.3C20.9 22.3 18.4 19 18.4 14C18.4 9 20.9 5.7 24.9 5.7C27.3 5.7 29.1 6.7 30.4 8.7L28.1 10.8Z"
          fill="#0A0C0F"
        />
      </svg>
    </div>
  );
}

const SIZE_CLASSES = {
  xs: "w-6 h-6 text-[10px]",
  sm: "w-8 h-8 text-xs",
  md: "w-11 h-11 text-sm",
  lg: "w-12 h-12 text-base",
  xl: "w-20 h-20 text-2xl",
  "2xl": "w-28 h-28 text-3xl",
} as const;

const ICON_CLASSES = {
  xs: "w-3 h-3",
  sm: "w-4 h-4",
  md: "w-5 h-5",
  lg: "w-5 h-5",
  xl: "w-9 h-9",
  "2xl": "w-12 h-12",
} as const;

const DOT_CLASSES = {
  xs: "w-2 h-2 border",
  sm: "w-2.5 h-2.5 border-[1.5px]",
  md: "w-3 h-3 border-2",
  lg: "w-3.5 h-3.5 border-2",
  xl: "w-4 h-4 border-2",
  "2xl": "w-5 h-5 border-[3px]",
} as const;

const STATUS_BG: Record<UserStatus, string> = {
  online: "bg-[#22E58B] shadow-[0_0_8px_rgba(34,229,139,0.75)]",
  away: "bg-[#FBBF24]",
  busy: "bg-[#FF4D5E]",
  offline: "bg-[#525A66]",
};

export function Avatar({
  name,
  src,
  color = "#C8FF00",
  size = "md",
  status = null,
  isGroup = false,
  isChannel = false,
  isSaved = false,
  isBot = false,
  className = "",
}: {
  name: string;
  src?: string | null;
  color?: string;
  size?: keyof typeof SIZE_CLASSES;
  status?: UserStatus | null;
  isGroup?: boolean;
  isChannel?: boolean;
  isSaved?: boolean;
  isBot?: boolean;
  className?: string;
}) {
  const isLight =
    color.toLowerCase() === "#c8ff00" || color.toLowerCase() === "#22e58b";
  const shape = isGroup || isChannel || isSaved || isBot ? "rounded-2xl" : "rounded-full";
  const resolvedSrc = withSessionUrl(src);

  const cleanName = stripFormattingTags(name);
  const parts = cleanName.split(/\s+/).filter(Boolean);
  const initials =
    parts.length === 0
      ? "MC"
      : parts.length === 1
        ? Array.from(parts[0]).slice(0, 2).join("").toUpperCase()
        : `${Array.from(parts[0])[0] ?? ""}${Array.from(parts[1])[0] ?? ""}`.toUpperCase();

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {isSaved ? (
        <div
          className={`${SIZE_CLASSES[size]} ${shape} mc-saved-gradient text-[#080B0E] flex items-center justify-center ring-1 ring-white/30 shadow-[0_6px_22px_rgba(200,255,0,0.26)] select-none`}
        >
          <Bookmark className={`${ICON_CLASSES[size]} fill-current`} />
        </div>
      ) : isBot && !resolvedSrc ? (
        <div
          className={`${SIZE_CLASSES[size]} ${shape} bg-gradient-to-br from-[#C8FF00] via-[#38BDF8] to-[#8B7CFF] text-[#080B0E] flex items-center justify-center ring-1 ring-white/30 shadow-[0_6px_22px_rgba(56,189,248,0.28)] select-none`}
        >
          <Bot className={`${ICON_CLASSES[size]} stroke-[2.4]`} />
        </div>
      ) : resolvedSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedSrc}
          alt={cleanName || "Avatar"}
          loading="lazy"
          decoding="async"
          className={`${SIZE_CLASSES[size]} ${shape} object-cover object-center ring-1 ring-white/20 bg-[#181D26]`}
        />
      ) : (
        <div
          style={{
            background: `linear-gradient(135deg, ${color} 0%, ${color}99 100%)`,
            color: isLight ? "#0A0C0F" : "#FFFFFF",
          }}
          className={`${SIZE_CLASSES[size]} ${shape} flex items-center justify-center font-semibold tracking-tight ring-1 ring-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] select-none`}
        >
          {isChannel ? (
            <Megaphone className={`${ICON_CLASSES[size]} stroke-[2.5]`} />
          ) : (
            initials
          )}
        </div>
      )}
      {status && status !== "offline" && !isSaved && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 ${DOT_CLASSES[size]} ${STATUS_BG[status]} rounded-full border-[#0B0E14]`}
          title={
            status === "online"
              ? "В сети"
              : status === "away"
                ? "Отошёл"
                : "Не беспокоить"
          }
        />
      )}
    </div>
  );
}
