import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stories } from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import {
  parsePremiumReaction,
  toPremiumReactionKey,
} from "@/lib/premium-emojis";
import { normalizeReactionEmoji } from "@/lib/reactions";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: storyId } = await context.params;
  try {
    const body = await req.json().catch(() => null);
    const isPremium = isUserPremiumActive(auth.user);

    const premiumItem = parsePremiumReaction(body?.emoji);
    let reactionKey: string | null = null;

    if (premiumItem) {
      if (!isPremium) {
        return NextResponse.json(
          {
            error: "Премиум и неоновые реакции доступны только с подпиской MC Premium",
            code: "PREMIUM_REQUIRED",
          },
          { status: 403 }
        );
      }
      reactionKey = toPremiumReactionKey(premiumItem.id);
    } else {
      reactionKey = normalizeReactionEmoji(body?.emoji);
    }

    if (!reactionKey) {
      return NextResponse.json({ error: "Выберите реакцию" }, { status: 400 });
    }

    const [story] = await db
      .select()
      .from(stories)
      .where(eq(stories.id, storyId))
      .limit(1);

    if (!story || new Date(story.expiresAt).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "История не найдена или истекла" },
        { status: 404 }
      );
    }

    const maxReactions = isPremium ? 3 : 1;

    const current: Record<string, string[]> = {};
    for (const [k, list] of Object.entries(story.reactions ?? {})) {
      if (Array.isArray(list) && list.length > 0) current[k] = [...list];
    }

    const existing = current[reactionKey] ? [...current[reactionKey]] : [];
    const idx = existing.indexOf(auth.user.id);
    let replaced = false;

    if (idx >= 0) {
      existing.splice(idx, 1);
      if (existing.length === 0) delete current[reactionKey];
      else current[reactionKey] = existing;
    } else {
      const myEmojis = Object.entries(current)
        .filter(([, uids]) => uids.includes(auth.user.id))
        .map(([k]) => k);
      if (myEmojis.length >= maxReactions) {
        if (isPremium) {
          return NextResponse.json(
            {
              error: "Можно поставить до 3 реакций на одну историю. Уберите одну, чтобы добавить новую.",
              code: "REACTION_LIMIT",
              reactions: current,
            },
            { status: 400 }
          );
        }
        for (const old of myEmojis) {
          const filtered = (current[old] ?? []).filter((u) => u !== auth.user.id);
          if (filtered.length === 0) delete current[old];
          else current[old] = filtered;
        }
        replaced = true;
      }
      const nextList = current[reactionKey] ? [...current[reactionKey]] : [];
      nextList.push(auth.user.id);
      current[reactionKey] = nextList;
    }

    await db.update(stories).set({ reactions: current }).where(eq(stories.id, storyId));

    const myReactions = Object.entries(current)
      .filter(([, uids]) => uids.includes(auth.user.id))
      .map(([k]) => k);

    return NextResponse.json({
      reactions: current,
      myReactions,
      replaced,
      maxReactions,
    });
  } catch (err) {
    console.error("POST /api/stories/[id]/react error:", err);
    return NextResponse.json({ error: "Ошибка реакции" }, { status: 500 });
  }
}
