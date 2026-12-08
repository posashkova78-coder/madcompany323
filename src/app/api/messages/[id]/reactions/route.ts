import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, messages } from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import { handleBotMessageReaction, isConversationWithBot } from "@/lib/bot";
import {
  parsePremiumReaction,
  toPremiumReactionKey,
} from "@/lib/premium-emojis";
import { normalizeReactionEmoji } from "@/lib/reactions";

export const dynamic = "force-dynamic";

const FREE_MAX_REACTIONS = 1;
const PREMIUM_MAX_REACTIONS = 3;

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: msgId } = await context.params;
  try {
    const body = await req.json().catch(() => null);
    const callerIsPremium = isUserPremiumActive(auth.user);
    const premiumItem = parsePremiumReaction(body?.emoji);
    let emoji: string | null = null;
    if (premiumItem) {
      if (!callerIsPremium) {
        return NextResponse.json(
          {
            error: "Премиум и неоновые реакции доступны только с подпиской MC Premium",
            code: "PREMIUM_REQUIRED",
          },
          { status: 403 }
        );
      }
      emoji = toPremiumReactionKey(premiumItem.id);
    } else {
      emoji = normalizeReactionEmoji(body?.emoji);
    }
    if (!emoji) {
      return NextResponse.json({ error: "Выберите корректную реакцию" }, { status: 400 });
    }

    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!msg) {
      return NextResponse.json({ error: "Сообщение не найдено" }, { status: 404 });
    }

    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, msg.conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    const isPremium = isUserPremiumActive(auth.user);
    const maxReactions = isPremium ? PREMIUM_MAX_REACTIONS : FREE_MAX_REACTIONS;

    const current: Record<string, string[]> = {};
    for (const [k, list] of Object.entries(msg.reactions ?? {})) {
      if (Array.isArray(list) && list.length > 0) {
        current[k] = [...list];
      }
    }

    const existingList = current[emoji] ? [...current[emoji]] : [];
    const idx = existingList.indexOf(auth.user.id);
    let added = false;
    let replaced = false;

    if (idx >= 0) {
      // Toggle off own reaction
      existingList.splice(idx, 1);
      if (existingList.length === 0) delete current[emoji];
      else current[emoji] = existingList;
    } else {
      // Count how many distinct reactions this user currently has on this message
      const myEmojis = Object.entries(current)
        .filter(([, uids]) => uids.includes(auth.user.id))
        .map(([k]) => k);

      if (myEmojis.length >= maxReactions) {
        if (isPremium) {
          return NextResponse.json(
            {
              error: `Можно поставить не более ${PREMIUM_MAX_REACTIONS} реакций на одно сообщение. Уберите одну, чтобы поставить новую.`,
              code: "REACTION_LIMIT",
              maxReactions,
              reactions: current,
            },
            { status: 400 }
          );
        }
        // For regular (non-Premium) user: replace previous reaction so max=1 is strictly enforced
        for (const oldKey of myEmojis) {
          const filtered = (current[oldKey] ?? []).filter((u) => u !== auth.user.id);
          if (filtered.length === 0) delete current[oldKey];
          else current[oldKey] = filtered;
        }
        replaced = true;
      }

      const nextList = current[emoji] ? [...current[emoji]] : [];
      nextList.push(auth.user.id);
      current[emoji] = nextList;
      added = true;
    }

    await db
      .update(messages)
      .set({ reactions: current })
      .where(eq(messages.id, msgId));

    if (added && (await isConversationWithBot(msg.conversationId))) {
      void handleBotMessageReaction({
        conversationId: msg.conversationId,
        messageId: msg.id,
        user: auth.user,
        emoji,
        added,
      }).catch(() => {});
    }

    return NextResponse.json({
      reactions: current,
      added,
      replaced,
      maxReactions,
    });
  } catch (err) {
    console.error("POST /api/messages/[id]/reactions error:", err);
    return NextResponse.json({ error: "Ошибка реакции" }, { status: 500 });
  }
}
