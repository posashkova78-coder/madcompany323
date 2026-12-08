import { NextResponse } from "next/server";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import { sendPushToUsers } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const result = await sendPushToUsers([auth.user.id], {
      type: "test",
      title: "MC: MadCompany · Push активен ⚡",
      body: "Фоновые уведомления о сообщениях и входящих звонках работают!",
      tag: "mc-test-push",
      url: "/",
      vibrate: [200, 100, 200],
    });

    if (result.sent === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "Нет активных подписок на этом устройстве. Сначала включите Push-уведомления.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("POST /api/push/test error:", err);
    return NextResponse.json(
      { error: "Не удалось отправить тестовое уведомление" },
      { status: 500 }
    );
  }
}
