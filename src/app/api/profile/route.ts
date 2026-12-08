import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  AVATAR_COLORS,
  getAuthFromRequest,
  isUserPremiumActive,
  serializeUser,
  unauthorizedResponse,
} from "@/lib/auth";
import {
  isPremiumNameFont,
  normalizeNameColor,
  normalizeNameFont,
} from "@/lib/text-format";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const isPremium = isUserPremiumActive(auth.user);
    const updates: Partial<typeof users.$inferInsert> = {};

    if ("displayName" in body) {
      const name = String(body.displayName ?? "").trim();
      if (name.length < 2 || name.length > 60) {
        return NextResponse.json(
          { error: "Ник должен содержать от 2 до 60 символов" },
          { status: 400 }
        );
      }
      updates.displayName = name;
    }

    if ("nameFont" in body) {
      const requestedFont = normalizeNameFont(body.nameFont);
      if (isPremiumNameFont(requestedFont) && !isPremium) {
        return NextResponse.json(
          {
            error: "Премиум-шрифты никнейма доступны только с подпиской MC Premium",
            code: "PREMIUM_REQUIRED",
          },
          { status: 403 }
        );
      }
      updates.nameFont = requestedFont;
    }

    if ("nameColor" in body) {
      const raw = body.nameColor;
      if (raw === null || raw === "") {
        updates.nameColor = null;
      } else {
        if (!isPremium) {
          return NextResponse.json(
            {
              error: "Цвет никнейма доступен только с подпиской MC Premium",
              code: "PREMIUM_REQUIRED",
            },
            { status: 403 }
          );
        }
        const normalized = normalizeNameColor(raw);
        if (!normalized) {
          return NextResponse.json({ error: "Некорректный цвет никнейма" }, { status: 400 });
        }
        updates.nameColor = normalized;
      }
    }

    if ("roleTitle" in body) {
      updates.roleTitle = String(body.roleTitle ?? "").trim().slice(0, 80);
    }

    if ("bio" in body) {
      updates.bio = String(body.bio ?? "").trim().slice(0, 240);
    }

    if ("statusEmoji" in body) {
      const raw = body.statusEmoji;
      updates.statusEmoji =
        raw && typeof raw === "string" && raw.trim()
          ? raw.trim().slice(0, 16)
          : null;
    }

    if ("avatarColor" in body) {
      const color = String(body.avatarColor ?? "").trim();
      if (AVATAR_COLORS.includes(color) || /^#[0-9a-fA-F]{6}$/.test(color)) {
        updates.avatarColor = color;
      }
    }

    if ("avatarUrl" in body) {
      const raw = body.avatarUrl;
      if (raw === null || raw === "") {
        updates.avatarUrl = null;
      } else if (typeof raw === "string") {
        const cleaned = raw.trim().split("?")[0];
        if (cleaned.startsWith("/api/uploads/") || /^https?:\/\//i.test(cleaned)) {
          updates.avatarUrl = cleaned.slice(0, 500);
        }
      }
    }

    if ("allowCalls" in body && typeof body.allowCalls === "boolean") {
      updates.allowCalls = body.allowCalls;
    }

    if ("invitePrivacy" in body) {
      const val = String(body.invitePrivacy ?? "");
      if (val === "link" || val === "everyone") {
        updates.invitePrivacy = val;
      }
    }

    if ("status" in body) {
      const st = String(body.status ?? "");
      if (st === "online" || st === "away" || st === "busy") {
        updates.status = st;
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ user: auth.publicUser });
    }

    updates.lastSeenAt = new Date();
    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, auth.user.id))
      .returning();

    return NextResponse.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error("PATCH /api/profile error:", err);
    return NextResponse.json(
      { error: "Не удалось обновить профиль" },
      { status: 500 }
    );
  }
}
