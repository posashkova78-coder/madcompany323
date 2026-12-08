import { NextResponse } from "next/server";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import { syncLegacyAccountData } from "@/lib/legacy-bridge";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  if (!auth.legacyToken || !auth.user.legacyId) {
    return NextResponse.json(
      {
        error:
          "Для повторной синхронизации войдите с юзернеймом и старым кодом из предыдущей версии",
      },
      { status: 400 }
    );
  }

  try {
    const stats = await syncLegacyAccountData(
      auth.user.id,
      auth.user.legacyId,
      auth.legacyToken,
      auth.session.id
    );
    return NextResponse.json({ ok: true, stats });
  } catch (err) {
    console.error("POST /api/auth/sync-legacy error:", err);
    return NextResponse.json(
      { error: "Не удалось синхронизировать чаты" },
      { status: 500 }
    );
  }
}
