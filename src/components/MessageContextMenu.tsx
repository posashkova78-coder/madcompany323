"use client";

import { useEffect } from "react";
import {
  Bookmark,
  Copy,
  Forward,
  Link2,
  MessageCircle,
  Pencil,
  Pin,
  Plus,
  Reply,
  Trash2,
} from "lucide-react";
import { AnimatedEmoji, ModalPortal } from "@/components/StyledText";
import { QUICK_REACTION_LIST } from "@/lib/reactions";
import type { MessageDTO } from "@/lib/types";

export function MessageContextMenu({
  message,
  coords,
  isChannel,
  isSaved,
  isPinned,
  canPost,
  canEdit,
  canDelete,
  onClose,
  onReact,
  onOpenAllReactions,
  onReply,
  onForward,
  onEdit,
  onCopyText,
  onCopyLink,
  onSaveToBookmarks,
  onTogglePin,
  onOpenComments,
  onDelete,
}: {
  message: MessageDTO;
  coords: { x: number; y: number };
  isChannel: boolean;
  isSaved: boolean;
  isPinned: boolean;
  canPost: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onOpenAllReactions: () => void;
  onReply: () => void;
  onForward: () => void;
  onEdit: () => void;
  onCopyText: () => void;
  onCopyLink: () => void;
  onSaveToBookmarks: () => void;
  onTogglePin: () => void;
  onOpenComments: () => void;
  onDelete: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const vw = typeof window !== "undefined" ? window.innerWidth : 400;
  const vh = typeof window !== "undefined" ? window.innerHeight : 700;
  const menuW = 264;
  const menuH = 380;
  const left = Math.max(12, Math.min(vw - menuW - 12, coords.x - menuW / 2));
  const top = Math.max(12, Math.min(vh - menuH - 16, coords.y - 48));

  const hasText = Boolean(
    message.content?.trim() ||
      message.poll?.question?.trim() ||
      message.giveaway?.conditions?.trim()
  );

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[72] bg-black/45 backdrop-blur-[3px]"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      >
        <div
          role="menu"
          aria-label="Меню сообщения"
          style={{ left, top, width: menuW }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[73] space-y-2 mc-context-pop"
        >
          {/* Animated Quick Reactions Pill */}
          <div className="mc-liquid-menu rounded-full px-2 py-1.5 flex items-center justify-between gap-0.5">
            {QUICK_REACTION_LIST.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  onReact(em);
                  onClose();
                }}
                className="w-8 h-8 rounded-full hover:bg-white/12 text-lg flex items-center justify-center transition-transform hover:scale-125 cursor-pointer"
                title={`Реакция ${em}`}
              >
                <AnimatedEmoji emoji={em} />
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAllReactions();
              }}
              className="w-7 h-7 rounded-full bg-[#C8FF00]/18 hover:bg-[#C8FF00]/30 text-[#C8FF00] flex items-center justify-center cursor-pointer shrink-0"
              title="Все 150 реакций"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>

          {/* Actions List */}
          <div className="mc-liquid-menu rounded-2xl p-1.5 space-y-0.5 text-[13px]">
            {canPost && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onReply();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-white/90 hover:text-white transition-colors cursor-pointer"
              >
                <Reply className="w-4 h-4 text-[#C8FF00]" />
                <span>Ответить</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onForward();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-white/90 hover:text-white transition-colors cursor-pointer"
            >
              <Forward className="w-4 h-4 text-[#38BDF8]" />
              <span>Переслать</span>
            </button>

            {canEdit && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onEdit();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-white/90 hover:text-white transition-colors cursor-pointer"
              >
                <Pencil className="w-4 h-4 text-[#C8FF00]" />
                <span>Изменить</span>
              </button>
            )}

            {isChannel && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onOpenComments();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-[#C8FF00] transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Комментарии</span>
                {message.commentsCount > 0 && (
                  <span className="ml-auto text-[11px] font-mono opacity-75">
                    {message.commentsCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onCopyLink();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-white/90 hover:text-white transition-colors cursor-pointer"
            >
              <Link2 className="w-4 h-4 text-white/65" />
              <span>Копировать ссылку</span>
            </button>

            {hasText && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onCopyText();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-white/90 hover:text-white transition-colors cursor-pointer"
              >
                <Copy className="w-4 h-4 text-white/65" />
                <span>Копировать текст</span>
              </button>
            )}

            {!isSaved && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onSaveToBookmarks();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-white/90 hover:text-white transition-colors cursor-pointer"
              >
                <Bookmark className="w-4 h-4 text-[#22E58B]" />
                <span>В избранное</span>
              </button>
            )}

            {canPost && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onTogglePin();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-white/90 hover:text-white transition-colors cursor-pointer"
              >
                <Pin className="w-4 h-4 text-white/65" />
                <span>{isPinned ? "Открепить" : "Закрепить"}</span>
              </button>
            )}

            {canDelete && (
              <>
                <div className="my-1 h-px bg-white/[0.08]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClose();
                    onDelete();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#FF4D5E]/18 text-[#FF7A87] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Удалить</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
