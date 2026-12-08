import crypto from "crypto";
import { NextResponse } from "next/server";
import { asc, eq, gt, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { stories, storyViews, userBlocks, users } from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  serializeUser,
  unauthorizedResponse,
} from "@/lib/auth";
import { sanitizeRichMessageContent } from "@/lib/text-format";
import type { StoryBgTheme, StoryDTO, StoryGroupDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_BG_THEMES: StoryBgTheme[] = [
  "obsidian-lime",
  "aurora",
  "cyber-cyan",
  "sunset",
  "royal-gold",
  "midnight-rose",
];

function normalizeBgTheme(raw: unknown): StoryBgTheme {
  if (typeof raw === "string" && VALID_BG_THEMES.includes(raw as StoryBgTheme)) {
    return raw as StoryBgTheme;
  }
  return "obsidian-lime";
}

export async function GET(req: Request) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  try {
    const now = new Date();
    const [activeRows, blockRows] = await Promise.all([
      db
        .select()
        .from(stories)
        .where(gt(stories.expiresAt, now))
        .orderBy(asc(stories.createdAt))
        .limit(300),
      db
        .select()
        .from(userBlocks)
        .where(
          or(
            eq(userBlocks.blockerId, auth.user.id),
            eq(userBlocks.blockedId, auth.user.id)
          )
        ),
    ]);

    if (activeRows.length === 0) {
      return NextResponse.json(
        { groups: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const excludedUserIds = new Set<string>();
    for (const b of blockRows) {
      if (b.blockerId === auth.user.id) excludedUserIds.add(b.blockedId);
      if (b.blockedId === auth.user.id) excludedUserIds.add(b.blockerId);
    }

    const visibleRows = activeRows.filter((s) => !excludedUserIds.has(s.userId));
    if (visibleRows.length === 0) {
      return NextResponse.json(
        { groups: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const storyIds = visibleRows.map((s) => s.id);
    const authorIds = Array.from(new Set(visibleRows.map((s) => s.userId)));

    const [authorRows, myViewRows] = await Promise.all([
      db.select().from(users).where(inArray(users.id, authorIds)),
      db
        .select({ storyId: storyViews.storyId })
        .from(storyViews)
        .where(eq(storyViews.viewerId, auth.user.id)),
    ]);

    const authorMap = new Map(authorRows.map((u) => [u.id, serializeUser(u)]));
    const viewedSet = new Set(
      myViewRows.filter((v) => storyIds.includes(v.storyId)).map((v) => v.storyId)
    );

    const byUser = new Map<string, StoryDTO[]>();
    for (const s of visibleRows) {
      const reactions = s.reactions ?? {};
      const myReactions = Object.entries(reactions)
        .filter(([, uids]) => Array.isArray(uids) && uids.includes(auth.user.id))
        .map(([emoji]) => emoji);

      const dto: StoryDTO = {
        id: s.id,
        userId: s.userId,
        mediaType:
          s.mediaType === "video" || s.mediaType === "text" ? s.mediaType : "image",
        mediaUrl: s.mediaUrl ?? null,
        mediaMime: s.mediaMime ?? null,
        caption: s.caption ?? "",
        bgTheme: normalizeBgTheme(s.bgTheme),
        durationSec: Math.max(4, Math.min(30, s.durationSec || 6)),
        viewsCount: s.viewsCount ?? 0,
        reactions,
        myReactions,
        isViewedByMe: s.userId === auth.user.id || viewedSet.has(s.id),
        createdAt: new Date(s.createdAt).toISOString(),
        expiresAt: new Date(s.expiresAt).toISOString(),
      };
      const arr = byUser.get(s.userId) ?? [];
      arr.push(dto);
      byUser.set(s.userId, arr);
    }

    const groups: StoryGroupDTO[] = [];
    for (const [uid, list] of byUser.entries()) {
      const author = authorMap.get(uid);
      if (!author) continue;
      const isMine = uid === auth.user.id;
      const unseenCount = isMine ? 0 : list.filter((s) => !s.isViewedByMe).length;
      const latestAt = list[list.length - 1]?.createdAt ?? now.toISOString();
      groups.push({
        user: author,
        isMine,
        hasUnseen: unseenCount > 0,
        unseenCount,
        latestAt,
        stories: list,
      });
    }

    // Own stories first, then users with unseen stories (newest first), then seen stories
    groups.sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime();
    });

    return NextResponse.json(
      { groups },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/stories error:", err);
    return NextResponse.json({ error: "Ошибка загрузки историй" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  // Publishing stories is strictly restricted to active MC Premium users
  if (!isUserPremiumActive(auth.user)) {
    return NextResponse.json(
      {
        error: "Публикация историй доступна только пользователям с подпиской MC Premium",
        code: "PREMIUM_REQUIRED",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const mediaType =
      body.mediaType === "video" || body.mediaType === "text"
        ? body.mediaType
        : "image";

    let mediaUrl: string | null = null;
    if (typeof body.mediaUrl === "string" && body.mediaUrl.trim()) {
      const raw = body.mediaUrl.trim();
      if (raw.startsWith("/api/uploads/") || /^https?:\/\//i.test(raw)) {
        mediaUrl = raw.startsWith("/api/uploads/") ? raw.split("?")[0] : raw;
      }
    }

    const mediaMime =
      typeof body.mediaMime === "string"
        ? body.mediaMime.trim().slice(0, 100) || null
        : null;

    const caption = sanitizeRichMessageContent(
      String(body.caption ?? "").trim().slice(0, 600),
      true
    );

    if (mediaType === "text" && !caption) {
      return NextResponse.json(
        { error: "Введите текст для истории" },
        { status: 400 }
      );
    }
    if ((mediaType === "image" || mediaType === "video") && !mediaUrl) {
      return NextResponse.json(
        { error: "Загрузите фото или видео для истории" },
        { status: 400 }
      );
    }

    const ttlHoursRaw = Number(body.ttlHours ?? 24);
    const ttlHours = [6, 12, 24, 48].includes(ttlHoursRaw) ? ttlHoursRaw : 24;
    const durationRaw = Number(body.durationSec ?? (mediaType === "video" ? 15 : 6));
    const durationSec = Number.isFinite(durationRaw)
      ? Math.max(4, Math.min(30, Math.round(durationRaw)))
      : 6;

    const bgTheme = normalizeBgTheme(body.bgTheme);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);

    const [created] = await db
      .insert(stories)
      .values({
        id: crypto.randomUUID(),
        userId: auth.user.id,
        mediaType,
        mediaUrl,
        mediaMime,
        caption,
        bgTheme,
        durationSec,
        viewsCount: 0,
        reactions: {},
        createdAt: now,
        expiresAt,
      })
      .returning();

    const dto: StoryDTO = {
      id: created.id,
      userId: created.userId,
      mediaType,
      mediaUrl: created.mediaUrl ?? null,
      mediaMime: created.mediaMime ?? null,
      caption: created.caption,
      bgTheme,
      durationSec: created.durationSec,
      viewsCount: 0,
      reactions: {},
      myReactions: [],
      isViewedByMe: true,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    return NextResponse.json({ story: dto }, { status: 201 });
  } catch (err) {
    console.error("POST /api/stories error:", err);
    return NextResponse.json(
      { error: "Не удалось опубликовать историю" },
      { status: 500 }
    );
  }
}
