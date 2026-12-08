import { NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { getUserPushCount, getVapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const keys = await getVapidKeys();
    const auth = await getAuthFromRequest(req, false);
    const subscriptionCount = auth ? await getUserPushCount(auth.user.id) : 0;
    return NextResponse.json({
      publicKey: keys.publicKey,
      subscriptionCount,
    });
  } catch (err) {
    console.error("GET /api/push/vapid error:", err);
    return NextResponse.json(
      { error: "Не удалось получить ключ Push-уведомлений" },
      { status: 500 }
    );
  }
}
