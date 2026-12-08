import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { calls, conversationMembers } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import { getSingleCallDTO } from "@/lib/messenger-queries";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: callId } = await context.params;
  try {
    const [call] = await db
      .select()
      .from(calls)
      .where(eq(calls.id, callId))
      .limit(1);
    if (!call) {
      return NextResponse.json({ error: "Звонок не найден" }, { status: 404 });
    }

    const [mem] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, call.conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);
    if (!mem) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const action = String(body?.action ?? "");
    const durationSec =
      typeof body?.durationSec === "number" && body.durationSec >= 0
        ? Math.floor(body.durationSec)
        : call.durationSec;

    if (action === "answer") {
      if (call.status !== "ringing" && call.status !== "active") {
        return NextResponse.json({ error: "Звонок уже завершён" }, { status: 409 });
      }
      await db
        .update(calls)
        .set({
          status: "active",
          calleeId: call.calleeId ?? (call.callerId !== auth.user.id ? auth.user.id : null),
        })
        .where(and(eq(calls.id, callId), eq(calls.status, "ringing")));
    } else if (action === "decline") {
      if (call.status === "ringing") {
        await db
          .update(calls)
          .set({ status: "declined", endedAt: new Date() })
          .where(eq(calls.id, callId));
      }
    } else if (action === "miss") {
      if (call.status === "ringing") {
        await db
          .update(calls)
          .set({ status: "missed", endedAt: new Date() })
          .where(eq(calls.id, callId));
      }
    } else if (action === "end") {
      const terminalStatus =
        call.status === "declined"
          ? "declined"
          : call.status === "missed"
            ? "missed"
            : call.status === "ringing" && call.callerId === auth.user.id
              ? "missed"
              : "ended";
      await db
        .update(calls)
        .set({
          status: terminalStatus,
          durationSec: Math.max(call.durationSec, durationSec),
          endedAt: call.endedAt ?? new Date(),
        })
        .where(eq(calls.id, callId));
    } else {
      return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
    }

    const dto = await getSingleCallDTO(callId, auth.user.id);
    return NextResponse.json({ call: dto });
  } catch (err) {
    console.error("PATCH /api/calls/[id] error:", err);
    return NextResponse.json({ error: "Ошибка обновления звонка" }, { status: 500 });
  }
}
