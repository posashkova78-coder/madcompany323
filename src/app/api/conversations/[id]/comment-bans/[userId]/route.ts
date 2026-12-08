import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { channelCommentBans, conversationMembers } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; userId: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId, userId } = await context.params;
  try {
    const [myMem] = await db
      .select({ role: conversationMembers.role })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, convId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!myMem || (myMem.role !== "owner" && myMem.role !== "admin")) {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    await db
      .delete(channelCommentBans)
      .where(
        and(
          eq(channelCommentBans.conversationId, convId),
          eq(channelCommentBans.userId, userId)
        )
      );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/conversations/[id]/comment-bans/[userId] error:", err);
    return NextResponse.json({ error: "Не удалось разбанить" }, { status: 500 });
  }
}
