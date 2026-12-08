import crypto from "crypto";
import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { stories, storyViews, users } from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import { normalizeNameColor, normalizeNameFont } from "@/lib/text-format";
import type { StoryViewerDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  const { id: storyId } = await context.params;
  try {
    const [story] = await db
      .select()
      .from(stories)
      .where(eq(stories.id, storyId))
      .limit(1);

    if (!story) {
      return NextResponse.json({ error: "История не найдена" }, { status: 404 });
    }
    if (story.userId !== auth.user.id) {
      return NextResponse.json(
        { error: "Список просмотров доступен только автору истории" },
        { status: 403 }
      );
    }

    const rows = await db
      .select({
        view: storyViews,
        viewer: users,
      })
      .from(storyViews)
      .innerJoin(users, eq(users.id, storyViews.viewerId))
      .where(eq(storyViews.storyId, storyId))
      .orderBy(desc(storyViews.viewedAt))
      .limit(200);

    const viewers: StoryViewerDTO[] = rows.map(({ view, viewer }) => {
      const prem = isUserPremiumActive(viewer);
      return {
        userId: viewer.id,
        username: viewer.username,
        displayName: viewer.displayName,
        avatarUrl: viewer.avatarUrl ?? null,
        avatarColor: viewer.avatarColor || "#C8FF00",
        nameFont: prem ? normalizeNameFont(viewer.nameFont) : "default",
        nameColor: prem ? normalizeNameColor(viewer.nameColor) : null,
        isPremium: prem,
        viewedAt: new Date(view.viewedAt).toISOString(),
      };
    });

    return NextResponse.json({ viewers, viewsCount: story.viewsCount });
  } catch (err) {
    console.error("GET /api/stories/[id]/view error:", err);
    return NextResponse.json({ error: "Ошибка загрузки просмотров" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  const { id: storyId } = await context.params;
  try {
    const [story] = await db
      .select({ id: stories.id, userId: stories.userId, viewsCount: stories.viewsCount })
      .from(stories)
      .where(eq(stories.id, storyId))
      .limit(1);

    if (!story) {
      return NextResponse.json({ error: "История не найдена" }, { status: 404 });
    }

    if (story.userId === auth.user.id) {
      return NextResponse.json({ ok: true, viewsCount: story.viewsCount });
    }

    const [inserted] = await db
      .insert(storyViews)
      .values({
        id: crypto.randomUUID(),
        storyId,
        viewerId: auth.user.id,
      })
      .onConflictDoNothing()
      .returning({ id: storyViews.id });

    if (inserted) {
      const [upd] = await db
        .update(stories)
        .set({ viewsCount: sql`${stories.viewsCount} + 1` })
        .where(eq(stories.id, storyId))
        .returning({ viewsCount: stories.viewsCount });
      return NextResponse.json({ ok: true, viewsCount: upd?.viewsCount ?? story.viewsCount + 1 });
    }

    return NextResponse.json({ ok: true, viewsCount: story.viewsCount });
  } catch (err) {
    console.error("POST /api/stories/[id]/view error:", err);
    return NextResponse.json({ error: "Ошибка отметки просмотра" }, { status: 500 });
  }
}
