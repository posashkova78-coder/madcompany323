import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stories } from "@/db/schema";
import {
  getAuthFromRequest,
  isBotOwnerUser,
  unauthorizedResponse,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id } = await context.params;
  try {
    const [story] = await db
      .select()
      .from(stories)
      .where(eq(stories.id, id))
      .limit(1);

    if (!story) {
      return NextResponse.json({ error: "История не найдена" }, { status: 404 });
    }

    if (story.userId !== auth.user.id && !isBotOwnerUser(auth.user)) {
      return NextResponse.json(
        { error: "Удалить можно только свою историю" },
        { status: 403 }
      );
    }

    await db.delete(stories).where(eq(stories.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/stories/[id] error:", err);
    return NextResponse.json({ error: "Не удалось удалить историю" }, { status: 500 });
  }
}
