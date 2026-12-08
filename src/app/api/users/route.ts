import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  getAuthFromRequest,
  normalizeUsername,
  serializeUser,
  unauthorizedResponse,
} from "@/lib/auth";
import { getDirectChatPeers } from "@/lib/messenger-queries";
import { stripFormattingTags } from "@/lib/text-format";

export const dynamic = "force-dynamic";

/**
 * Privacy-preserving contacts endpoint:
 * - Returns ONLY users with whom the caller already has a direct conversation.
 * - Never leaks/enumerates the full user directory.
 * - When searching for a new person to start a DM (`?q=username`, 3+ chars, without `scope=peers`),
 *   allows matching an exact @username so friends can still find each other privately.
 */
export async function GET(req: Request) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  try {
    const url = new URL(req.url);
    const rawQ = url.searchParams.get("q")?.trim() ?? "";
    const scope = url.searchParams.get("scope")?.trim() ?? "";
    const q = normalizeUsername(rawQ);

    const peers = await getDirectChatPeers(auth.user.id);

    if (!rawQ) {
      return NextResponse.json({ users: peers });
    }

    const qLower = rawQ.replace(/^@+/, "").toLowerCase();
    const matchedPeers = peers.filter(
      (u) =>
        u.username.toLowerCase().includes(qLower) ||
        stripFormattingTags(u.displayName).toLowerCase().includes(qLower)
    );

    if (scope === "peers") {
      return NextResponse.json({ users: matchedPeers });
    }

    // Exact @username lookup so users can message someone they know by handle
    if (q.length >= 3 && /^[a-z0-9_]{3,28}$/.test(q)) {
      const alreadyIncluded = matchedPeers.some((u) => u.username === q);
      if (!alreadyIncluded) {
        const [exact] = await db
          .select()
          .from(users)
          .where(and(eq(users.username, q), ne(users.id, auth.user.id)))
          .limit(1);
        if (exact) {
          matchedPeers.unshift(serializeUser(exact));
        }
      }
    }

    return NextResponse.json({ users: matchedPeers });
  } catch (err) {
    console.error("GET /api/users error:", err);
    return NextResponse.json({ error: "Ошибка сервера" }, { status: 500 });
  }
}
