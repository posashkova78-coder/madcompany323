import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import {
  clearSessionCookie,
  extractRequestToken,
  hashSessionToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const token = extractRequestToken(req);
    if (token) {
      const tokenHash = hashSessionToken(token);
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).catch(() => {});
    }
    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res);
    return res;
  } catch {
    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res);
    return res;
  }
}
