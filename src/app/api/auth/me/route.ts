import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accountCodes } from "@/db/schema";
import {
  getAuthFromRequest,
  getNetworkMemberCount,
  serializeInviteCodeMeta,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await getAuthFromRequest(req, true);
    if (!auth) {
      return NextResponse.json(
        { user: null, code: "SESSION_INVALID" },
        { status: 401 }
      );
    }

    const [codeRow] = await db
      .select()
      .from(accountCodes)
      .where(eq(accountCodes.userId, auth.user.id))
      .limit(1);

    const networkMemberCount = await getNetworkMemberCount();

    return NextResponse.json({
      user: auth.publicUser,
      inviteCodeMeta: serializeInviteCodeMeta(codeRow),
      networkMemberCount,
      hasLegacyLink: Boolean(auth.legacyToken && auth.user.legacyId),
    });
  } catch (err) {
    console.error("GET /api/auth/me error:", err);
    return NextResponse.json(
      { error: "Ошибка сервера" },
      { status: 500 }
    );
  }
}
