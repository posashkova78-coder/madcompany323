import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { userBlocks } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { userId } = await context.params;
  if (!userId) {
    return NextResponse.json({ error: "Некорректный пользователь" }, { status: 400 });
  }

  try {
    await db
      .delete(userBlocks)
      .where(
        and(
          eq(userBlocks.blockerId, auth.user.id),
          eq(userBlocks.blockedId, userId)
        )
      );

    return NextResponse.json({ ok: true, unblockedUserId: userId });
  } catch (err) {
    console.error("DELETE /api/blocks/[userId] error:", err);
    return NextResponse.json(
      { error: "Не удалось разблокировать пользователя" },
      { status: 500 }
    );
  }
}
