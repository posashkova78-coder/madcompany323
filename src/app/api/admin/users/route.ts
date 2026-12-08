import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  getAuthFromRequest,
  isBotOwnerUser,
  serializeUser,
  unauthorizedResponse,
} from "@/lib/auth";
import { stripFormattingTags } from "@/lib/text-format";

export const dynamic = "force-dynamic";

/**
 * Owner-only (@madcompany) endpoint listing all network users (searchable by @username or displayName)
 * for granting/revoking MC Premium and controlling bot access.
 */
export async function GET(req: Request) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  if (!isBotOwnerUser(auth.user)) {
    return NextResponse.json(
      { error: "Доступно только владельцу @madcompany" },
      { status: 403 }
    );
  }

  try {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") ?? "").trim().replace(/^@+/, "").toLowerCase();

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.isBot, false))
      .orderBy(desc(users.isPremium), desc(users.lastSeenAt))
      .limit(500);

    const list = rows
      .filter((u) => {
        if (!q) return true;
        return (
          u.username.toLowerCase().includes(q) ||
          stripFormattingTags(u.displayName).toLowerCase().includes(q)
        );
      })
      .map(serializeUser);

    return NextResponse.json(
      { users: list, total: list.length },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/users error:", err);
    return NextResponse.json({ error: "Ошибка загрузки пользователей" }, { status: 500 });
  }
}
