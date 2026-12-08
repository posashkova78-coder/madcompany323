import crypto from "crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { userBlocks, users } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import { normalizeNameFont } from "@/lib/text-format";
import type { BlockedUserDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const rows = await db
      .select({
        block: userBlocks,
        target: users,
      })
      .from(userBlocks)
      .innerJoin(users, eq(users.id, userBlocks.blockedId))
      .where(eq(userBlocks.blockerId, auth.user.id))
      .orderBy(desc(userBlocks.createdAt));

    const blocked: BlockedUserDTO[] = rows.map(({ block, target }) => ({
      id: block.id,
      userId: target.id,
      username: target.username,
      displayName: target.displayName,
      avatarUrl: target.avatarUrl ?? null,
      avatarColor: target.avatarColor || "#C8FF00",
      nameFont: normalizeNameFont(target.nameFont),
      blockedAt: new Date(block.createdAt).toISOString(),
    }));

    return NextResponse.json({ blocked });
  } catch (err) {
    console.error("GET /api/blocks error:", err);
    return NextResponse.json({ error: "Ошибка загрузки чёрного списка" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const body = await req.json().catch(() => null);
    const targetUserId = String(body?.targetUserId ?? "").trim();
    if (!targetUserId || targetUserId === auth.user.id) {
      return NextResponse.json(
        { error: "Нельзя заблокировать самого себя" },
        { status: 400 }
      );
    }

    const [target] = await db
      .select({ id: users.id, isBot: users.isBot })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
    }

    await db
      .insert(userBlocks)
      .values({
        id: crypto.randomUUID(),
        blockerId: auth.user.id,
        blockedId: target.id,
      })
      .onConflictDoNothing();

    return NextResponse.json({ ok: true, blockedUserId: target.id }, { status: 201 });
  } catch (err) {
    console.error("POST /api/blocks error:", err);
    return NextResponse.json(
      { error: "Не удалось заблокировать пользователя" },
      { status: 500 }
    );
  }
}
