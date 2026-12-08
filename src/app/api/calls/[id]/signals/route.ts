import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, asc, eq, gte, ne } from "drizzle-orm";
import { db } from "@/db";
import { calls, callSignals, conversationMembers } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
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

    const url = new URL(req.url);
    const afterParam = url.searchParams.get("after");
    const afterDate = afterParam ? new Date(afterParam) : null;
    const validAfter = afterDate && !Number.isNaN(afterDate.getTime()) ? afterDate : null;

    const conditions = [
      eq(callSignals.callId, callId),
      ne(callSignals.senderId, auth.user.id),
    ];
    if (validAfter) {
      // Use gte with 10ms overlap so ICE candidates arriving in the same millisecond are never dropped
      conditions.push(gte(callSignals.createdAt, new Date(validAfter.getTime() - 10)));
    }

    const rows = await db
      .select()
      .from(callSignals)
      .where(and(...conditions))
      .orderBy(asc(callSignals.createdAt));

    return NextResponse.json({
      status: call.status,
      signals: rows.map((r) => ({
        id: r.id,
        callId: r.callId,
        senderId: r.senderId,
        signalType: r.signalType,
        payload: r.payload,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/calls/[id]/signals error:", err);
    return NextResponse.json({ error: "Ошибка сигналинга" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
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
    const signalType = String(body?.signalType ?? "");
    if (!["offer", "answer", "ice", "hangup"].includes(signalType)) {
      return NextResponse.json({ error: "Неверный тип сигнала" }, { status: 400 });
    }

    const payload =
      body?.payload && typeof body.payload === "object"
        ? (body.payload as Record<string, unknown>)
        : {};

    await db.insert(callSignals).values({
      id: crypto.randomUUID(),
      callId,
      senderId: auth.user.id,
      signalType,
      payload,
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/calls/[id]/signals error:", err);
    return NextResponse.json({ error: "Ошибка отправки сигнала" }, { status: 500 });
  }
}
