import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  conversationMembers,
  giveawayParticipants,
  giveaways,
} from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import {
  finalizeSingleGiveaway,
  getGiveawayDTOByMessageId,
} from "@/lib/giveaways";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: msgId } = await context.params;
  try {
    const [gw] = await db
      .select()
      .from(giveaways)
      .where(eq(giveaways.messageId, msgId))
      .limit(1);

    if (!gw) {
      return NextResponse.json({ error: "Розыгрыш не найден" }, { status: 404 });
    }

    // Check active subscription to the channel (strict requirement)
    const [membership] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, gw.conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json(
        { error: "Для участия в розыгрыше необходимо подписаться на этот канал" },
        { status: 403 }
      );
    }

    // If deadline passed, auto-finalize immediately
    if (gw.status === "active" && new Date(gw.endsAt).getTime() <= Date.now()) {
      await finalizeSingleGiveaway(gw.id);
      const updated = await getGiveawayDTOByMessageId(msgId, auth.user.id);
      return NextResponse.json({
        giveaway: updated,
        finalized: true,
        message: "Розыгрыш уже завершён — итоги опубликованы в канале",
      });
    }

    const body = await req.json().catch(() => ({}));
    if (body?.action === "finalize") {
      const isAdmin = membership.role === "owner" || membership.role === "admin";
      if (!isAdmin) {
        return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
      }
      if (gw.status === "active") {
        await finalizeSingleGiveaway(gw.id);
      }
      const updated = await getGiveawayDTOByMessageId(msgId, auth.user.id);
      return NextResponse.json({ giveaway: updated, finalized: true });
    }

    if (gw.status !== "active") {
      return NextResponse.json(
        { error: "Розыгрыш уже завершён" },
        { status: 400 }
      );
    }

    const [inserted] = await db
      .insert(giveawayParticipants)
      .values({
        id: crypto.randomUUID(),
        giveawayId: gw.id,
        userId: auth.user.id,
      })
      .onConflictDoNothing()
      .returning();

    const updated = await getGiveawayDTOByMessageId(msgId, auth.user.id);
    return NextResponse.json({
      giveaway: updated,
      alreadyParticipating: !inserted,
    });
  } catch (err) {
    console.error("POST /api/messages/[id]/giveaway error:", err);
    return NextResponse.json(
      { error: "Не удалось зарегистрировать участие" },
      { status: 500 }
    );
  }
}
