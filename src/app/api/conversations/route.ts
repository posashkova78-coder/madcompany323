import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, conversations, messages, userBlocks, users } from "@/db/schema";
import {
  generateInviteSlug,
  getAuthFromRequest,
  pickAvatarColor,
  unauthorizedResponse,
} from "@/lib/auth";
import { findOrCreateDirectWithBot } from "@/lib/bot";
import {
  ensureSavedConversation,
  findDirectConversation,
  getDiscoverableChannels,
  getUserConversations,
} from "@/lib/messenger-queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const url = new URL(req.url);
    const discover = url.searchParams.get("discover");
    if (discover === "channels") {
      const q = url.searchParams.get("q") ?? "";
      const channels = await getDiscoverableChannels(auth.user.id, q);
      return NextResponse.json({ channels });
    }

    const list = await getUserConversations(auth.user.id);
    return NextResponse.json({ conversations: list });
  } catch (err) {
    console.error("GET /api/conversations error:", err);
    return NextResponse.json({ error: "Ошибка загрузки чатов" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const type = String(body.type ?? "direct");

    if (type === "saved") {
      const conversationId = await ensureSavedConversation(auth.user.id);
      return NextResponse.json({ conversationId });
    }

    if (type === "bot") {
      const conversationId = await findOrCreateDirectWithBot(auth.user.id);
      if (!conversationId) {
        return NextResponse.json({ error: "Не удалось открыть чат с ботом" }, { status: 500 });
      }
      return NextResponse.json({ conversationId });
    }

    if (type === "direct") {
      const targetUserId = String(body.targetUserId ?? "").trim();
      if (!targetUserId) {
        return NextResponse.json({ error: "Выберите собеседника" }, { status: 400 });
      }
      if (targetUserId === auth.user.id) {
        const conversationId = await ensureSavedConversation(auth.user.id);
        return NextResponse.json({ conversationId });
      }

      const [target] = await db
        .select()
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);
      if (!target) {
        return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
      }

      const existingId = await findDirectConversation(auth.user.id, target.id);
      if (existingId) {
        return NextResponse.json({ conversationId: existingId });
      }

      const convId = crypto.randomUUID();
      const now = new Date();
      await db.insert(conversations).values({
        id: convId,
        type: "direct",
        title: target.displayName,
        description: "",
        avatarColor: target.avatarColor,
        createdById: auth.user.id,
        lastMessageAt: now,
        createdAt: now,
      });

      await db.insert(conversationMembers).values([
        {
          id: crypto.randomUUID(),
          conversationId: convId,
          userId: auth.user.id,
          role: "owner",
          lastReadAt: now,
          joinedAt: now,
        },
        {
          id: crypto.randomUUID(),
          conversationId: convId,
          userId: target.id,
          role: "member",
          lastReadAt: now,
          joinedAt: now,
        },
      ]);

      return NextResponse.json({ conversationId: convId }, { status: 201 });
    }

    if (type === "group" || type === "channel") {
      const title = String(body.title ?? "").trim().slice(0, 80);
      const description = String(body.description ?? "").trim().slice(0, 300);
      const rawAvatar =
        typeof body.avatarUrl === "string" && body.avatarUrl.trim()
          ? body.avatarUrl.trim().split("?")[0]
          : null;
      const avatarUrl =
        rawAvatar && (rawAvatar.startsWith("/api/uploads/") || /^https?:\/\//i.test(rawAvatar))
          ? rawAvatar
          : null;

      if (title.length < 2) {
        return NextResponse.json(
          { error: "Название должно содержать минимум 2 символа" },
          { status: 400 }
        );
      }

      const rawMemberIds: string[] = Array.isArray(body.memberIds)
        ? Array.from(
            new Set(
              body.memberIds
                .map((id: unknown) => String(id ?? "").trim())
                .filter((id: string) => id && id !== auth.user.id)
            )
          )
        : [];

      const validMemberIds: string[] = [];
      let skippedByPrivacyCount = 0;
      if (rawMemberIds.length > 0) {
        const [found, blockedByRows] = await Promise.all([
          db
            .select({ id: users.id, invitePrivacy: users.invitePrivacy, isBot: users.isBot })
            .from(users)
            .where(inArray(users.id, rawMemberIds)),
          db
            .select({ blockerId: userBlocks.blockerId })
            .from(userBlocks)
            .where(eq(userBlocks.blockedId, auth.user.id)),
        ]);
        const blockedBySet = new Set(blockedByRows.map((b) => b.blockerId));
        for (const u of found) {
          if (u.isBot) continue;
          if (u.invitePrivacy !== "everyone" || blockedBySet.has(u.id)) {
            skippedByPrivacyCount++;
          } else {
            validMemberIds.push(u.id);
          }
        }
      }

      const convId = crypto.randomUUID();
      const now = new Date();
      const inviteSlug = generateInviteSlug();

      await db.insert(conversations).values({
        id: convId,
        type,
        title,
        description,
        avatarUrl,
        avatarColor: pickAvatarColor(title),
        inviteSlug,
        createdById: auth.user.id,
        lastMessageAt: now,
        createdAt: now,
      });

      const membersToInsert = [
        {
          id: crypto.randomUUID(),
          conversationId: convId,
          userId: auth.user.id,
          role: "owner",
          lastReadAt: now,
          joinedAt: now,
        },
        ...validMemberIds.map((uid) => ({
          id: crypto.randomUUID(),
          conversationId: convId,
          userId: uid,
          role: "member",
          lastReadAt: new Date(now.getTime() - 1000),
          joinedAt: now,
        })),
      ];

      await db.insert(conversationMembers).values(membersToInsert);

      // Only add system creation notice in groups — keep channel feeds spotless!
      if (type === "group") {
        await db.insert(messages).values({
          id: crypto.randomUUID(),
          conversationId: convId,
          senderId: auth.user.id,
          kind: "system",
          content: `${auth.user.displayName} создал(а) группу «${title}»`,
          reactions: {},
          createdAt: now,
          updatedAt: now,
        });
      }

      return NextResponse.json(
        { conversationId: convId, inviteSlug, skippedByPrivacyCount },
        { status: 201 }
      );
    }

    return NextResponse.json({ error: "Неизвестный тип чата" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/conversations error:", err);
    return NextResponse.json({ error: "Не удалось создать чат" }, { status: 500 });
  }
}
