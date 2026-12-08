import { NextResponse } from "next/server";
import { lt } from "drizzle-orm";
import { db } from "@/db";
import { stories } from "@/db/schema";
import { finalizeDueGiveaways } from "@/lib/giveaways";
import { publishDueScheduledPosts } from "@/lib/scheduled-posts";

export const dynamic = "force-dynamic";

function isAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return true;
  const auth = req.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  try {
    const url = new URL(req.url);
    return url.searchParams.get("secret") === secret;
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [finalized, publishedScheduled] = await Promise.all([
    finalizeDueGiveaways(true),
    publishDueScheduledPosts(true),
    db
      .delete(stories)
      .where(lt(stories.expiresAt, new Date(Date.now() - 3600_000)))
      .catch(() => {}),
  ]);
  return NextResponse.json({
    ok: true,
    finalized,
    publishedScheduled,
    checkedAt: new Date().toISOString(),
  });
}

export async function POST(req: Request) {
  return GET(req);
}
