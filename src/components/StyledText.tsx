"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, Sparkles } from "lucide-react";
import { PREMIUM_EMOJI_BY_ID, parsePremiumReaction } from "@/lib/premium-emojis";
import { findAnimatedReaction } from "@/lib/reactions";
import {
  getNameFontClass,
  parseStyledName,
  SAFE_HEX_COLOR_RE,
} from "@/lib/text-format";
import type { NameFontStyle } from "@/lib/types";

/**
 * Safely renders nicknames, channel titles, forwarded names, and menu headings.
 * Supports Premium nickname fonts (12 styles), Premium custom nickname coloring,
 * and a smooth animated Premium glow/shimmer highlight.
 */
export function StyledName({
  text,
  font = "default",
  color = null,
  className = "",
  isPremium = false,
  isBot = false,
  allowPreview = false,
}: {
  text: string | null | undefined;
  font?: NameFontStyle | null;
  color?: string | null;
  className?: string;
  isPremium?: boolean;
  isBot?: boolean;
  allowPreview?: boolean;
}) {
  const segments = parseStyledName(text);
  const canUsePremiumStyle = Boolean(isPremium || allowPreview);
  const effectiveFont: NameFontStyle =
    canUsePremiumStyle && font ? font : "default";
  const baseFontCls = getNameFontClass(effectiveFont);

  const isGradientFont = effectiveFont === "aurora" || effectiveFont === "gold";
  const safeColor =
    canUsePremiumStyle && !isGradientFont && color && SAFE_HEX_COLOR_RE.test(color)
      ? color.toUpperCase()
      : null;

  const isAnimatedPremium = Boolean((isPremium || allowPreview) && !isBot);
  const premiumAnimCls = isAnimatedPremium
    ? isGradientFont || effectiveFont === "neon"
      ? ""
      : safeColor
        ? "mc-premium-name-glow"
        : "mc-premium-name-shimmer"
    : "";

  const nameStyle: React.CSSProperties | undefined = safeColor
    ? ({
        color: safeColor,
        "--mc-name-glow": `${safeColor}AA`,
        "--mc-name-glow-soft": `${safeColor}44`,
      } as React.CSSProperties)
    : undefined;

  return (
    <span className={`inline-flex items-center gap-1 min-w-0 max-w-full ${className}`}>
      <span
        style={nameStyle}
        className={`truncate ${baseFontCls} ${premiumAnimCls}`}
      >
        {segments.map((seg, idx) => {
          const segFont =
            canUsePremiumStyle && seg.font ? getNameFontClass(seg.font) : "";
          const cls = [
            segFont,
            seg.bold ? "font-bold" : "",
            seg.italic ? "italic" : "",
            seg.underline ? "underline underline-offset-2" : "",
            seg.strike ? "line-through" : "",
            seg.code ? "font-mono text-[0.92em] px-1 rounded bg-white/10" : "",
          ]
            .filter(Boolean)
            .join(" ");
          if (!cls) return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
          return (
            <span key={idx} className={cls}>
              {seg.text}
            </span>
          );
        })}
      </span>
      {isBot && (
        <span
          title="Официальный бот"
          className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-md bg-[#C8FF00]/18 border border-[#C8FF00]/40 text-[#C8FF00] text-[9px] font-bold uppercase tracking-wide shrink-0"
        >
          <Bot className="w-2.5 h-2.5" />
          BOT
        </span>
      )}
      {!isBot && isPremium && (
        <span
          title="MC Premium"
          className="mc-premium-badge inline-flex items-center justify-center w-4 h-4 rounded-full bg-gradient-to-br from-[#C8FF00]/35 to-[#00F0FF]/25 border border-[#C8FF00]/55 text-[#C8FF00] shrink-0"
        >
          <Sparkles className="w-2.5 h-2.5 fill-current" />
        </span>
      )}
    </span>
  );
}

/**
 * Inline animated Premium emoji rendered seamlessly inside messages and channel posts.
 */
export function InlinePremiumEmoji({ id }: { id: string }) {
  const item = PREMIUM_EMOJI_BY_ID.get(id.toLowerCase());
  if (!item) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.src}
      alt={item.fallback}
      title={item.label}
      decoding="async"
      className="mc-pe-inline"
    />
  );
}

/**
 * Renders an animated reaction emoji with its configured neon glow and CSS animation.
 */
export function AnimatedEmoji({
  emoji,
  className = "",
  animate = true,
  imgSizeClass = "w-5 h-5",
}: {
  emoji: string;
  className?: string;
  animate?: boolean;
  imgSizeClass?: string;
}) {
  const premium = parsePremiumReaction(emoji);
  if (premium) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={premium.src}
        alt={premium.fallback}
        title={premium.label}
        decoding="async"
        className={`inline-block object-contain select-none pointer-events-none ${imgSizeClass} ${className}`}
      />
    );
  }

  const meta = findAnimatedReaction(emoji);
  const animCls = animate && meta ? `mc-rx-${meta.anim}` : "inline-block";
  const style = meta
    ? ({ "--rx-glow": meta.glow } as React.CSSProperties)
    : undefined;

  return (
    <span className={`${animCls} leading-none select-none ${className}`} style={style}>
      {meta ? meta.emoji : emoji}
    </span>
  );
}

/**
 * Renders modals & floating menus cleanly into document.body so parent backdrop-filter /
 * overflow-hidden containers never clip, freeze, or bleed through behind overlays.
 */
export function ModalPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
