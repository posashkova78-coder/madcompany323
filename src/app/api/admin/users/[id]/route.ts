import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  getAuthFromRequest,
  isBotOwnerUser,
  isUserPremiumActive,
  serializeUser,
  unauthorizedResponse,
} from "@/lib/auth";
import { sendPremiumGrantedBotMessage } from "@/lib/bot";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  if (!isBotOwnerUser(auth.user)) {
    return NextResponse.json(
      { error: "Доступно только владельцу @madcompany" },
      { status: 403 }
    );
  }

  const { id: targetId } = await context.params;
  try {
    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
    }
    if (isBotOwnerUser(target)) {
      return NextResponse.json(
        { error: "Нельзя изменять статус владельца @madcompany" },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const wasPremium = isUserPremiumActive(target);
    const updates: Partial<typeof users.$inferInsert> = {};
    if (typeof body.isPremium === "boolean") {
      updates.isPremium = body.isPremium;
      updates.premiumUntil = null;
    }
    if (typeof body.isBlockedFromBot === "boolean") {
      updates.isBlockedFromBot = body.isBlockedFromBot;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ user: serializeUser(target) });
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, targetId))
      .returning();

    // Automatically deliver celebratory bot message & Push notification when granting Premium
    if (body.isPremium === true && !wasPremium) {
      void sendPremiumGrantedBotMessage(updated).catch(() => {});
    }

    return NextResponse.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error("PATCH /api/admin/users/[id] error:", err);
    return NextResponse.json({ error: "Ошибка обновления пользователя" }, { status: 500 });
  }
}
