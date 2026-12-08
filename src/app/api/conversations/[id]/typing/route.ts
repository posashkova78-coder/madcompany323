import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId } = await context.params;
  const typingUntil = new Date(Date.now() + 4500);

  await db
    .update(conversationMembers)
    .set({ typingUntil })
    .where(
      and(
        eq(conversationMembers.conversationId, convId),
        eq(conversationMembers.userId, auth.user.id)
      )
    )
    .catch(() => {});

  return NextResponse.json({ ok: true });
}
