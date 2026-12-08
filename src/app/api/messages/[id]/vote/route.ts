import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, messages, polls, pollVotes, users } from "@/db/schema";
import { getAuthFromRequest, serializeUser, unauthorizedResponse } from "@/lib/auth";
import { buildPollDTO } from "@/lib/messenger-queries";
import type { PublicUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: msgId } = await context.params;
  try {
    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);
    if (!msg) {
      return NextResponse.json({ error: "Опрос не найден" }, { status: 404 });
    }

    const [membership] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, msg.conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);
    if (!membership) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    const [pollRow] = await db
      .select()
      .from(polls)
      .where(eq(polls.messageId, msgId))
      .limit(1);
    if (!pollRow) {
      return NextResponse.json({ error: "Опрос не найден" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    let currentPoll = pollRow;

    if (body?.close === true) {
      const canClose =
        msg.senderId === auth.user.id ||
        membership.role === "owner" ||
        membership.role === "admin";
      if (!canClose) {
        return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
      }
      const [upd] = await db
        .update(polls)
        .set({ isClosed: true })
        .where(eq(polls.id, pollRow.id))
        .returning();
      currentPoll = upd;
    } else if (body?.retract === true) {
      if (pollRow.isClosed || pollRow.correctOptionId) {
        return NextResponse.json({ error: "Нельзя отменить голос" }, { status: 400 });
      }
      await db
        .delete(pollVotes)
        .where(
          and(eq(pollVotes.pollId, pollRow.id), eq(pollVotes.userId, auth.user.id))
        );
    } else if (typeof body?.optionId === "string" && body.optionId.trim()) {
      if (pollRow.isClosed) {
        return NextResponse.json({ error: "Опрос завершён" }, { status: 400 });
      }
      const optionId = body.optionId.trim();
      const valid = pollRow.options.some((o) => o.id === optionId);
      if (!valid) {
        return NextResponse.json({ error: "Вариант не найден" }, { status: 400 });
      }

      const myExisting = await db
        .select()
        .from(pollVotes)
        .where(
          and(eq(pollVotes.pollId, pollRow.id), eq(pollVotes.userId, auth.user.id))
        );

      if (pollRow.correctOptionId && myExisting.length > 0) {
        return NextResponse.json(
          { error: "В викторине можно ответить только один раз" },
          { status: 400 }
        );
      }

      if (pollRow.allowMultiple) {
        const already = myExisting.find((v) => v.optionId === optionId);
        if (already) {
          await db.delete(pollVotes).where(eq(pollVotes.id, already.id));
        } else {
          await db
            .insert(pollVotes)
            .values({
              id: crypto.randomUUID(),
              pollId: pollRow.id,
              optionId,
              userId: auth.user.id,
            })
            .onConflictDoNothing();
        }
      } else {
        if (myExisting.length > 0) {
          await db
            .delete(pollVotes)
            .where(
              and(eq(pollVotes.pollId, pollRow.id), eq(pollVotes.userId, auth.user.id))
            );
        }
        await db
          .insert(pollVotes)
          .values({
            id: crypto.randomUUID(),
            pollId: pollRow.id,
            optionId,
            userId: auth.user.id,
          })
          .onConflictDoNothing();
      }
    } else {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const voteRows = await db
      .select()
      .from(pollVotes)
      .where(eq(pollVotes.pollId, currentPoll.id));

    const userIds = Array.from(new Set(voteRows.map((v) => v.userId)));
    const userMap = new Map<string, PublicUser>();
    if (userIds.length > 0) {
      const uRows = await db.select().from(users).where(inArray(users.id, userIds));
      for (const u of uRows) userMap.set(u.id, serializeUser(u));
    }

    return NextResponse.json({
      poll: buildPollDTO(currentPoll, voteRows, userMap, auth.user.id),
    });
  } catch (err) {
    console.error("POST /api/messages/[id]/vote error:", err);
    return NextResponse.json({ error: "Ошибка голосования" }, { status: 500 });
  }
}
