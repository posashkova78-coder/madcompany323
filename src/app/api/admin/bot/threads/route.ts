import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { botLogs, users } from "@/db/schema";
import {
  getAuthFromRequest,
  isBotOwnerUser,
  serializeUser,
  unauthorizedResponse,
} from "@/lib/auth";
import type { BotLogDTO, BotThreadDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  if (!isBotOwnerUser(auth.user)) {
    return NextResponse.json(
      { error: "Доступно только владельцу @madcompany" },
      { status: 403 }
    );
  }

  try {
    const logs = await db
      .select()
      .from(botLogs)
      .orderBy(desc(botLogs.createdAt))
      .limit(1000);

    if (logs.length === 0) {
      return NextResponse.json({ threads: [], totalUnread: 0 });
    }

    const userIds = Array.from(new Set(logs.map((l) => l.userId)));
    const userRows = await db
      .select()
      .from(users)
      .where(inArray(users.id, userIds));
    const userMap = new Map(userRows.map((u) => [u.id, serializeUser(u)]));

    const byConv = new Map<
      string,
      {
        userId: string;
        unreadCount: number;
        totalMessages: number;
        lastLog: BotLogDTO | null;
      }
    >();

    for (const row of logs) {
      let entry = byConv.get(row.conversationId);
      const dto: BotLogDTO = {
        id: row.id,
        conversationId: row.conversationId,
        userId: row.userId,
        messageId: row.messageId ?? null,
        direction: row.direction as BotLogDTO["direction"],
        kind: row.kind,
        content: row.content,
        attachmentUrl: row.attachmentUrl ?? null,
        attachmentName: row.attachmentName ?? null,
        detectedReactions: row.detectedReactions ?? [],
        isReadByOwner: row.isReadByOwner,
        createdAt: new Date(row.createdAt).toISOString(),
      };
      if (!entry) {
        entry = {
          userId: row.userId,
          unreadCount: 0,
          totalMessages: 0,
          lastLog: dto,
        };
        byConv.set(row.conversationId, entry);
      }
      entry.totalMessages += 1;
      if (!row.isReadByOwner && (row.direction === "in" || row.direction === "reaction")) {
        entry.unreadCount += 1;
      }
    }

    const threads: BotThreadDTO[] = [];
    let totalUnread = 0;

    for (const [conversationId, info] of byConv.entries()) {
      const user = userMap.get(info.userId);
      if (!user) continue;
      totalUnread += info.unreadCount;
      threads.push({
        conversationId,
        user,
        unreadCount: info.unreadCount,
        totalMessages: info.totalMessages,
        lastLog: info.lastLog,
        updatedAt: info.lastLog?.createdAt ?? new Date().toISOString(),
      });
    }

    threads.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    return NextResponse.json(
      { threads, totalUnread },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/bot/threads error:", err);
    return NextResponse.json({ error: "Ошибка загрузки диалогов бота" }, { status: 500 });
  }
}
