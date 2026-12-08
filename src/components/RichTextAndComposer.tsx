"use client";

import React, {
  forwardRef,
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Bold,
  Code,
  EyeOff,
  Italic,
  Lock,
  Palette,
  Quote,
  RotateCcw,
  Underline,
} from "lucide-react";
import { InlinePremiumEmoji } from "@/components/StyledText";
import { PREMIUM_EMOJI_BY_ID } from "@/lib/premium-emojis";
import {
  decodeHtmlEntities,
  getNameFontClass,
  PREMIUM_TEXT_COLORS,
  SAFE_HEX_COLOR_RE,
} from "@/lib/text-format";

export type FormatAction = "bold" | "italic" | "underline" | "quote" | "spoiler" | "code";

const FORMAT_ITEMS: Array<{
  id: FormatAction;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "bold", label: "Жирный", title: "Жирный · Ctrl/⌘ + B · **текст**", icon: Bold },
  { id: "italic", label: "Курсив", title: "Курсив · Ctrl/⌘ + I · *текст*", icon: Italic },
  {
    id: "underline",
    label: "Подчёркнутый",
    title: "Подчёркнутый · Ctrl/⌘ + U · __текст__",
    icon: Underline,
  },
  { id: "quote", label: "Цитата", title: "Цитата · > текст", icon: Quote },
  {
    id: "spoiler",
    label: "Скрытый текст",
    title: "Скрытый текст · ||текст||",
    icon: EyeOff,
  },
  { id: "code", label: "Код", title: "Моноширинный текст · `код`", icon: Code },
];

export function FormatToolbar({
  onFormat,
  onApplyColor,
  activeColor,
  isPremium = false,
  onRequirePremium,
  onBeforeAction,
}: {
  onFormat: (action: FormatAction) => void;
  onApplyColor?: (hex: string | null) => void;
  activeColor?: string | null;
  isPremium?: boolean;
  onRequirePremium?: () => void;
  onBeforeAction?: () => void;
}) {
  const [showColors, setShowColors] = useState(false);

  return (
    <div
      onPointerDownCapture={() => onBeforeAction?.()}
      onTouchStartCapture={() => onBeforeAction?.()}
      className="border-b border-white/[0.08]"
    >
      <div
        role="toolbar"
        aria-label="Форматирование сообщения"
        className="flex items-center gap-1 px-2.5 py-1.5 overflow-x-auto mc-format-scroll"
      >
        <div className="flex items-center gap-1.5 px-1 sm:px-2 text-[10px] font-semibold tracking-wider text-white/45 uppercase shrink-0">
          <span
            className="text-sm normal-case font-bold transition-colors"
            style={{ color: activeColor ?? "#C8FF00" }}
          >
            Aa
          </span>
          <span className="hidden sm:block">Текст</span>
        </div>
        {FORMAT_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onFormat(item.id)}
              title={item.title}
              aria-label={item.label}
              className="h-8 min-w-8 px-2 rounded-lg flex items-center justify-center text-white/60 hover:text-[#C8FF00] hover:bg-[#C8FF00]/12 active:scale-95 focus-visible:ring-1 focus-visible:ring-[#C8FF00] outline-none transition-all cursor-pointer shrink-0"
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        {onApplyColor && (
          <>
            <span className="w-px h-4 bg-white/10 mx-0.5 shrink-0" />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!isPremium) {
                  onRequirePremium?.();
                  return;
                }
                setShowColors((v) => !v);
              }}
              title={
                isPremium
                  ? "Цвет текста (MC Premium)"
                  : "Цвет текста доступен только с MC Premium"
              }
              aria-label="Цвет текста"
              className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer shrink-0 border ${
                showColors || activeColor
                  ? "bg-white/[0.12] border-white/25 text-white"
                  : "border-transparent text-white/65 hover:text-[#C8FF00] hover:bg-[#C8FF00]/12"
              }`}
            >
              <Palette
                className="w-3.5 h-3.5"
                style={activeColor ? { color: activeColor } : undefined}
              />
              {activeColor ? (
                <span
                  className="w-2.5 h-2.5 rounded-full ring-1 ring-white/50"
                  style={{ backgroundColor: activeColor }}
                />
              ) : (
                <span className="hidden sm:inline">Цвет</span>
              )}
              {!isPremium && <Lock className="w-2.5 h-2.5 text-[#C8FF00]" />}
            </button>
          </>
        )}

        <span className="hidden lg:block ml-auto pl-2 text-[10px] text-white/30 whitespace-nowrap select-none">
          Выделите текст или выберите цвет
        </span>
      </div>

      {showColors && isPremium && onApplyColor && (
        <div className="px-3 py-2 bg-black/30 border-t border-white/[0.06] flex items-center gap-1.5 overflow-x-auto mc-format-scroll mc-animate-in">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onApplyColor(null);
              setShowColors(false);
            }}
            title="Обычный цвет"
            className="h-6 px-2 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-medium text-white/80 inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            Сброс
          </button>
          {PREMIUM_TEXT_COLORS.map((c) => {
            const selected = activeColor?.toUpperCase() === c.hex.toUpperCase();
            return (
              <button
                key={c.hex}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onApplyColor(c.hex);
                  setShowColors(false);
                }}
                title={c.name}
                aria-label={`Цвет ${c.name}`}
                style={{
                  backgroundColor: c.hex,
                  boxShadow: selected ? `0 0 12px ${c.hex}` : `0 0 6px ${c.glow}`,
                }}
                className={`w-6 h-6 rounded-full shrink-0 cursor-pointer transition-transform hover:scale-115 ${
                  selected ? "ring-2 ring-white scale-115" : "ring-1 ring-black/40"
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function markdownToHtml(md: string): string {
  if (!md) return "";
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;

  const formatInline = (line: string): string => {
    const escaped = escapeHtml(line);
    return escaped
      .replace(/\[pe:([a-z0-9_-]{2,24})\]/gi, (_, idRaw: string) => {
        const item = PREMIUM_EMOJI_BY_ID.get(idRaw.toLowerCase());
        if (!item) return "";
        return `<img data-pe="${item.id}" src="${item.src}" alt="${escapeHtml(item.fallback)}" class="mc-pe-inline" draggable="false" />`;
      })
      .replace(
        /\[color=(#[0-9a-fA-F]{6})\]([^\n]*?)\[\/color\]/gi,
        '<span data-color="$1" style="color:$1">$2</span>'
      )
      .replace(/\|\|([^|\n]+)\|\|/g, '<span data-spoiler="1">$1</span>')
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_\n]+)__/g, "<u>$1</u>")
      .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  };

  while (i < lines.length) {
    if (/^>\s?/.test(lines[i])) {
      const qLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        qLines.push(formatInline(lines[i].replace(/^>\s?/, "")));
        i++;
      }
      out.push(`<blockquote>${qLines.join("<br>")}</blockquote>`);
    } else {
      out.push(formatInline(lines[i]));
      i++;
    }
  }
  return out.join("<br>");
}

function nodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.nodeValue ?? "").replace(/\u00a0/g, " ");
  }
  if (!(node instanceof Element)) return "";
  const tag = node.tagName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "img") {
    const peId = node.getAttribute("data-pe");
    if (peId && PREMIUM_EMOJI_BY_ID.has(peId.toLowerCase())) {
      return `[pe:${peId.toLowerCase()}]`;
    }
    return node.getAttribute("alt") ?? "";
  }

  const inner = Array.from(node.childNodes).map(nodeToMarkdown).join("");
  if (tag === "strong" || tag === "b") return inner ? `**${inner}**` : "";
  if (tag === "em" || tag === "i") return inner ? `*${inner}*` : "";
  if (tag === "u") return inner ? `__${inner}__` : "";
  if (tag === "code") return inner ? `\`${inner}\`` : "";
  if (node.hasAttribute("data-spoiler")) return inner ? `||${inner}||` : "";
  const dataColor = node.getAttribute("data-color");
  if (dataColor && SAFE_HEX_COLOR_RE.test(dataColor)) {
    return inner ? `[color=${dataColor.toUpperCase()}]${inner}[/color]` : "";
  }
  if (tag === "blockquote") {
    return inner
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
  }
  return inner;
}

function editorToMarkdown(el: HTMLElement): string {
  let out = "";
  const children = Array.from(el.childNodes);
  children.forEach((child, idx) => {
    const tag = child instanceof Element ? child.tagName.toLowerCase() : "";
    const isBlock = tag === "div" || tag === "p" || tag === "blockquote";
    if (isBlock && idx > 0 && !out.endsWith("\n")) {
      out += "\n";
    }
    const text = nodeToMarkdown(child);
    out += text;
    if (tag === "blockquote" && idx < children.length - 1 && !out.endsWith("\n")) {
      out += "\n";
    }
  });
  return out.replace(/\u200B/g, "");
}

function placeCaretAtEnd(el: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

export interface RichComposerHandle {
  focus: () => void;
  saveSelection: () => void;
  insertText: (text: string) => void;
  insertPremiumEmoji: (id: string) => void;
  applyFormat: (action: FormatAction) => void;
  applyColor: (hex: string | null) => boolean;
}

export const RichComposer = forwardRef<
  RichComposerHandle,
  {
    value: string;
    onChange: (val: string) => void;
    onSend: (currentVal: string) => void;
    onPasteFile?: (file: File) => void;
    placeholder?: string;
    disabled?: boolean;
    activeColor?: string | null;
  }
>(function RichComposer(
  {
    value,
    onChange,
    onSend,
    onPasteFile,
    placeholder = "Сообщение...",
    disabled = false,
    activeColor = null,
  },
  ref
) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastMdRef = useRef<string>(value);

  const saveSelection = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const syncFromDom = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const md = editorToMarkdown(el);
    lastMdRef.current = md;
    onChange(md);
    saveSelection();
  }, [onChange, saveSelection]);

  const restoreRange = useCallback((): Range | null => {
    const el = editorRef.current;
    if (!el) return null;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return null;
    const saved = savedRangeRef.current;
    if (saved && el.contains(saved.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(saved);
      return saved;
    }
    if (sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      return sel.getRangeAt(0);
    }
    placeCaretAtEnd(el);
    return sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
  }, []);

  const insertText = useCallback(
    (text: string) => {
      const range = restoreRange();
      if (!range) return;
      if (!document.execCommand("insertText", false, text)) {
        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      syncFromDom();
    },
    [restoreRange, syncFromDom]
  );

  const applyFormat = useCallback(
    (action: FormatAction) => {
      const el = editorRef.current;
      const range = restoreRange();
      if (!el || !range) return;
      const sel = window.getSelection();
      if (!sel) return;

      if (action === "bold") {
        document.execCommand("bold");
        syncFromDom();
        return;
      }
      if (action === "italic") {
        document.execCommand("italic");
        syncFromDom();
        return;
      }
      if (action === "underline") {
        document.execCommand("underline");
        syncFromDom();
        return;
      }

      if (action === "quote") {
        if (!document.execCommand("formatBlock", false, "blockquote")) {
          const text = range.toString() || "Цитата";
          const bq = document.createElement("blockquote");
          bq.textContent = text;
          range.deleteContents();
          range.insertNode(bq);
          range.setStartAfter(bq);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        syncFromDom();
        return;
      }

      const selected = range.toString();
      if (action === "code") {
        const codeEl = document.createElement("code");
        codeEl.textContent = selected || "код";
        range.deleteContents();
        range.insertNode(codeEl);
        const space = document.createTextNode("\u00a0");
        codeEl.after(space);
        range.setStartAfter(space);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        syncFromDom();
        return;
      }

      if (action === "spoiler") {
        const span = document.createElement("span");
        span.setAttribute("data-spoiler", "1");
        span.textContent = selected || "спойлер";
        range.deleteContents();
        range.insertNode(span);
        const space = document.createTextNode("\u00a0");
        span.after(space);
        range.setStartAfter(space);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        syncFromDom();
      }
    },
    [restoreRange, syncFromDom]
  );

  const applyColor = useCallback(
    (hex: string | null): boolean => {
      const el = editorRef.current;
      const range = restoreRange();
      if (!el || !range) return false;
      const sel = window.getSelection();
      if (!sel) return false;
      const selected = range.toString();
      if (!selected) return false;

      if (!hex || !SAFE_HEX_COLOR_RE.test(hex)) {
        const textNode = document.createTextNode(selected);
        range.deleteContents();
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        syncFromDom();
        return true;
      }

      const upper = hex.toUpperCase();
      const span = document.createElement("span");
      span.setAttribute("data-color", upper);
      span.style.color = upper;
      span.textContent = selected;
      range.deleteContents();
      range.insertNode(span);
      const after = document.createTextNode("\u200B");
      span.after(after);
      range.setStartAfter(after);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      syncFromDom();
      return true;
    },
    [restoreRange, syncFromDom]
  );

  const insertPremiumEmoji = useCallback(
    (id: string) => {
      const item = PREMIUM_EMOJI_BY_ID.get(id.toLowerCase());
      if (!item) return;
      const range = restoreRange();
      if (!range) return;
      const img = document.createElement("img");
      img.setAttribute("data-pe", item.id);
      img.src = item.src;
      img.alt = item.fallback;
      img.className = "mc-pe-inline";
      img.draggable = false;
      range.deleteContents();
      range.insertNode(img);
      const spacer = document.createTextNode("\u200B");
      img.after(spacer);
      range.setStartAfter(spacer);
      range.collapse(true);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      syncFromDom();
    },
    [restoreRange, syncFromDom]
  );

  useImperativeHandle(ref, () => ({
    focus: () => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      placeCaretAtEnd(el);
    },
    saveSelection,
    insertText,
    insertPremiumEmoji,
    applyFormat,
    applyColor,
  }));

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastMdRef.current) {
      lastMdRef.current = value;
      el.innerHTML = markdownToHtml(value);
      if (value && document.activeElement === el) {
        placeCaretAtEnd(el);
      }
    }
  }, [value]);

  const isEmpty = !value.trim() && value.length === 0;

  return (
    <div className="relative flex-1 min-w-0">
      {isEmpty && (
        <span className="pointer-events-none absolute left-2 top-2 text-sm text-white/35 select-none truncate max-w-[calc(100%-16px)]">
          {placeholder}
        </span>
      )}
      <div
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder}
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={syncFromDom}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onBlur={saveSelection}
        onPaste={(e) => {
          const items = Array.from(e.clipboardData?.items ?? []);
          const fileItem = items.find((it) => it.kind === "file");
          if (fileItem && onPasteFile) {
            const file = fileItem.getAsFile();
            if (file) {
              e.preventDefault();
              onPasteFile(file);
              return;
            }
          }
          e.preventDefault();
          const text = e.clipboardData?.getData("text/plain") ?? "";
          document.execCommand("insertText", false, text);
          syncFromDom();
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && !e.shiftKey) {
            const k = e.key.toLowerCase();
            if (k === "b") {
              e.preventDefault();
              applyFormat("bold");
              return;
            }
            if (k === "i") {
              e.preventDefault();
              applyFormat("italic");
              return;
            }
            if (k === "u") {
              e.preventDefault();
              applyFormat("underline");
              return;
            }
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            const el = editorRef.current;
            const current = el ? editorToMarkdown(el) : value;
            onSend(current);
          }
        }}
        style={activeColor && SAFE_HEX_COLOR_RE.test(activeColor) ? { color: activeColor } : undefined}
        className="mc-rich-composer w-full min-h-[38px] max-h-36 overflow-y-auto mc-scroll px-2 py-2 text-sm text-white leading-relaxed outline-none break-words"
      />
    </div>
  );
});

function SpoilerSpan({ text, isOutgoing }: { text: string; isOutgoing: boolean }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      data-interactive="true"
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((prev) => !prev);
      }}
      aria-label={revealed ? "Скрыть спойлер" : "Показать скрытый текст"}
      title={revealed ? "Скрыть" : "Показать скрытый текст"}
      className={
        revealed
          ? `inline rounded px-1 cursor-pointer transition-colors ${
              isOutgoing ? "bg-[#0A0C0F]/12" : "bg-white/[0.1]"
            }`
          : `inline cursor-pointer ${
              isOutgoing ? "mc-spoiler-hidden-out" : "mc-spoiler-hidden"
            }`
      }
    >
      {text}
    </button>
  );
}

const INLINE_TOKEN_RE =
  /(\[pe:[a-z0-9_-]{2,24}\]|\[color=#[0-9a-fA-F]{6}\][^\n]*?\[\/color\]|\[font=[^\]]+\][^\n]*?\[\/font\]|<(?:strong|b)>[^\n]*?<\/(?:strong|b)>|<(?:em|i)>[^\n]*?<\/(?:em|i)>|<u>[^\n]*?<\/u>|<code>[^\n]*?<\/code>|\|\|[^|\n]+\|\||`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|https?:\/\/[^\s]+)/gi;

function renderInlineTokens(
  line: string,
  isOutgoing: boolean,
  onOpenInviteSlug?: (slug: string) => void
): React.ReactNode {
  const decoded = decodeHtmlEntities(line);
  return decoded.split(INLINE_TOKEN_RE).map((part, idx) => {
    if (!part) return null;

    const peMatch = part.match(/^\[pe:([a-z0-9_-]{2,24})\]$/i);
    if (peMatch) {
      return <InlinePremiumEmoji key={idx} id={peMatch[1]} />;
    }

    const colorMatch = part.match(/^\[color=(#[0-9a-fA-F]{6})\]([\s\S]*?)\[\/color\]$/i);
    if (colorMatch) {
      const hex = colorMatch[1].toUpperCase();
      return (
        <span
          key={idx}
          style={{
            color: hex,
            textShadow: `0 0 12px ${hex}44`,
          }}
          className="font-medium"
        >
          {renderInlineTokens(colorMatch[2], false, onOpenInviteSlug)}
        </span>
      );
    }

    const fontMatch = part.match(/^\[font=([^\]]+)\]([\s\S]*?)\[\/font\]$/i);
    if (fontMatch) {
      const f = fontMatch[1].toLowerCase();
      const cls = f.includes("unbound") || f.includes("display")
        ? getNameFontClass("unbounded")
        : f.includes("mono")
          ? getNameFontClass("mono")
          : f.includes("neon")
            ? getNameFontClass("neon")
            : f.includes("apple")
              ? getNameFontClass("apple")
              : "";
      return (
        <span key={idx} className={cls}>
          {fontMatch[2]}
        </span>
      );
    }

    const htmlBold = part.match(/^<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>$/i);
    if (htmlBold) {
      return (
        <strong key={idx} className="font-bold">
          {htmlBold[1]}
        </strong>
      );
    }
    const htmlItalic = part.match(/^<(?:em|i)>([\s\S]*?)<\/(?:em|i)>$/i);
    if (htmlItalic) {
      return (
        <em key={idx} className="italic">
          {htmlItalic[1]}
        </em>
      );
    }
    const htmlUnder = part.match(/^<u>([\s\S]*?)<\/u>$/i);
    if (htmlUnder) {
      return (
        <u key={idx} className="decoration-2 underline-offset-[3px]">
          {htmlUnder[1]}
        </u>
      );
    }
    const htmlCode = part.match(/^<code>([\s\S]*?)<\/code>$/i);
    if (htmlCode) {
      return (
        <code
          key={idx}
          className={`font-mono text-[12.5px] px-1.5 py-0.5 rounded-md ${
            isOutgoing
              ? "bg-[#0A0C0F]/14 text-[#0A0C0F]"
              : "bg-black/40 text-[#C8FF00] border border-white/10"
          }`}
        >
          {htmlCode[1]}
        </code>
      );
    }

    if (part.startsWith("||") && part.endsWith("||") && part.length > 4) {
      return <SpoilerSpan key={idx} text={part.slice(2, -2)} isOutgoing={isOutgoing} />;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className={`font-mono text-[12.5px] px-1.5 py-0.5 rounded-md ${
            isOutgoing
              ? "bg-[#0A0C0F]/14 text-[#0A0C0F]"
              : "bg-black/40 text-[#C8FF00] border border-white/10"
          }`}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {renderInlineTokens(part.slice(2, -2), isOutgoing, onOpenInviteSlug)}
        </strong>
      );
    }
    if (part.startsWith("__") && part.endsWith("__") && part.length > 4) {
      return (
        <u key={idx} className="decoration-2 underline-offset-[3px]">
          {renderInlineTokens(part.slice(2, -2), isOutgoing, onOpenInviteSlug)}
        </u>
      );
    }
    if (part.startsWith("~~") && part.endsWith("~~") && part.length > 4) {
      return (
        <s key={idx} className="line-through opacity-75">
          {renderInlineTokens(part.slice(2, -2), isOutgoing, onOpenInviteSlug)}
        </s>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {renderInlineTokens(part.slice(1, -1), isOutgoing, onOpenInviteSlug)}
        </em>
      );
    }
    if (/^https?:\/\//i.test(part)) {
      const m = part.match(/[?&]join=([a-zA-Z0-9_-]{4,32})/);
      if (m?.[1] && onOpenInviteSlug) {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenInviteSlug(m[1].toLowerCase());
            }}
            className={`underline underline-offset-2 break-all text-left cursor-pointer ${
              isOutgoing ? "text-[#0A0C0F] font-semibold" : "text-[#C8FF00] font-medium"
            }`}
          >
            {part}
          </button>
        );
      }
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`underline underline-offset-2 break-all ${
            isOutgoing ? "text-[#0A0C0F] font-medium" : "text-[#C8FF00]"
          }`}
        >
          {part}
        </a>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function expandMultilineColorTags(input: string): string {
  return input.replace(
    /\[color=(#[0-9a-fA-F]{6})\]([\s\S]*?)\[\/color\]/gi,
    (_, hex: string, body: string) =>
      body
        .split("\n")
        .map((ln) => (ln ? `[color=${hex}]${ln}[/color]` : ""))
        .join("\n")
  );
}

export function RichText({
  text,
  isOutgoing,
  onOpenInviteSlug,
}: {
  text: string;
  isOutgoing: boolean;
  onOpenInviteSlug?: (slug: string) => void;
}) {
  const normalized = expandMultilineColorTags(text.replace(/\r\n/g, "\n"));
  const lines = normalized.split("\n");
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    if (/^>\s?/.test(lines[i])) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      nodes.push(
        <blockquote
          key={`q-${i}`}
          className={`my-1 rounded-r-xl border-l-[3px] px-3 py-2 leading-relaxed ${
            isOutgoing
              ? "border-[#0A0C0F]/70 bg-[#0A0C0F]/10"
              : "border-[#C8FF00] bg-white/[0.06]"
          }`}
        >
          {quoteLines.map((ql, qIdx) => (
            <Fragment key={qIdx}>
              {qIdx > 0 && <br />}
              {renderInlineTokens(ql, isOutgoing, onOpenInviteSlug)}
            </Fragment>
          ))}
        </blockquote>
      );
    } else {
      const start = i;
      nodes.push(
        <Fragment key={`l-${start}`}>
          {nodes.length > 0 && <br />}
          {renderInlineTokens(lines[i], isOutgoing, onOpenInviteSlug)}
        </Fragment>
      );
      i++;
    }
  }

  return <>{nodes}</>;
}

function shouldIgnoreGesture(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("a, input, textarea, select, [contenteditable='true']")) return true;
  if (target.closest("button:not([data-message-photo])")) return true;
  return false;
}

/**
 * Rock-solid gesture container supporting:
 * - Smooth Double Tap (touch + mouse) -> opens context menu at tap coordinates
 * - Long Press (touch) & Right Click (mouse) -> opens context menu at coordinates
 * Prevents ghost clicks, scroll false-positives, and accidental double-tap text selection.
 */
export function MessagePressable({
  messageId,
  className,
  onOpenMenu,
  children,
}: {
  messageId: string;
  className: string;
  onOpenMenu: (id: string, coords: { x: number; y: number }) => void;
  children: React.ReactNode;
}) {
  const holdTimerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastTapRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const movedRef = useRef(false);

  function clearHoldTimer() {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }

  function fireMenu(x: number, y: number) {
    clearHoldTimer();
    suppressNextClickRef.current = true;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 380);
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    try {
      navigator.vibrate?.(14);
    } catch {
      // ignore
    }
    onOpenMenu(messageId, { x, y });
  }

  return (
    <div
      id={`msg-${messageId}`}
      className={`mc-message-pressable ${className}`}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        if (shouldIgnoreGesture(e.target)) return;
        movedRef.current = false;
        const pos = { x: e.clientX, y: e.clientY, time: Date.now() };
        startPosRef.current = pos;

        if (e.pointerType !== "mouse") {
          clearHoldTimer();
          holdTimerRef.current = window.setTimeout(() => {
            if (!movedRef.current && startPosRef.current) {
              fireMenu(startPosRef.current.x, startPosRef.current.y);
            }
          }, 460);
        }
      }}
      onPointerMove={(e) => {
        if (!startPosRef.current) return;
        if (
          Math.abs(e.clientX - startPosRef.current.x) > 14 ||
          Math.abs(e.clientY - startPosRef.current.y) > 14
        ) {
          movedRef.current = true;
          clearHoldTimer();
        }
      }}
      onPointerUp={(e) => {
        clearHoldTimer();
        if (e.pointerType === "mouse") {
          startPosRef.current = null;
          return;
        }
        const start = startPosRef.current;
        startPosRef.current = null;
        if (!start || movedRef.current) return;
        if (shouldIgnoreGesture(e.target)) return;

        const now = Date.now();
        const prev = lastTapRef.current;
        if (
          prev &&
          now - prev.time <= 320 &&
          Math.abs(e.clientX - prev.x) <= 34 &&
          Math.abs(e.clientY - prev.y) <= 34
        ) {
          lastTapRef.current = null;
          e.preventDefault();
          e.stopPropagation();
          fireMenu(e.clientX, e.clientY);
        } else {
          lastTapRef.current = { x: e.clientX, y: e.clientY, time: now };
        }
      }}
      onPointerCancel={() => {
        clearHoldTimer();
        startPosRef.current = null;
      }}
      onDoubleClick={(e) => {
        if (shouldIgnoreGesture(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        fireMenu(e.clientX, e.clientY);
      }}
      onContextMenu={(e) => {
        if (shouldIgnoreGesture(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        fireMenu(e.clientX, e.clientY);
      }}
      onClickCapture={(e) => {
        if (suppressNextClickRef.current) {
          e.stopPropagation();
          e.preventDefault();
          suppressNextClickRef.current = false;
        }
      }}
    >
      {children}
    </div>
  );
}
