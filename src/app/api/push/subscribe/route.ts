import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const body = await req.json().catch(() => null);
    const sub = body?.subscription ?? body;
    const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint.trim() : "";
    const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
    const authKey = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";

    if (!endpoint || !p256dh || !authKey || !endpoint.startsWith("https://")) {
      return NextResponse.json(
        { error: "Некорректные данные подписки Push" },
        { status: 400 }
      );
    }

    const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 300);
    const now = new Date();

    const [existing] = await db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint))
      .limit(1);

    if (existing) {
      await db
        .update(pushSubscriptions)
        .set({
          userId: auth.user.id,
          p256dh,
          auth: authKey,
          userAgent,
          updatedAt: now,
        })
        .where(eq(pushSubscriptions.id, existing.id));
    } else {
      await db.insert(pushSubscriptions).values({
        id: crypto.randomUUID(),
        userId: auth.user.id,
        endpoint,
        p256dh,
        auth: authKey,
        userAgent,
        createdAt: now,
        updatedAt: now,
      });
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Не удалось сохранить подписку на уведомления" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const body = await req.json().catch(() => ({}));
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";

    if (endpoint) {
      await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, auth.user.id),
            eq(pushSubscriptions.endpoint, endpoint)
          )
        );
    } else {
      await db
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, auth.user.id));
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/push/subscribe error:", err);
    return NextResponse.json({ error: "Ошибка отписки" }, { status: 500 });
  }
}
