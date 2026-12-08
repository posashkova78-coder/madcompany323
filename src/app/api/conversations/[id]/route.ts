import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, conversations, messages, users } from "@/db/schema";
import {
  generateInviteSlug,
  getAuthFromRequest,
  unauthorizedResponse,
} from "@/lib/auth";
import { getBlockStatus } from "@/lib/messenger-queries";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { id: convId } = await context.params;
  if (!convId) {
    return NextResponse.json({ error: "Чат не найден" }, { status: 404 });
  }

  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convId))
      .limit(1);
    if (!conv) {
      return NextResponse.json({ error: "Чат не найден" }, { status: 404 });
    }

    const [membership] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, convId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json({ error: "Нет доступа к чату" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const isOwner = membership.role === "owner";
    const isAdmin = membership.role === "owner" || membership.role === "admin";
    const memberUpdates: Partial<typeof conversationMembers.$inferInsert> = {};
    const convUpdates: Partial<typeof conversations.$inferInsert> = {};

    if (typeof body.isPinned === "boolean") {
      memberUpdates.isPinned = body.isPinned;
    }
    if (typeof body.isMuted === "boolean") {
      memberUpdates.isMuted = body.isMuted;
    }

    if ("pinnedMessageId" in body) {
      if (conv.type === "channel" && !isAdmin) {
        return NextResponse.json(
          { error: "Закреплять посты может только администратор канала" },
          { status: 403 }
        );
      }
      if (body.pinnedMessageId === null || body.pinnedMessageId === "") {
        convUpdates.pinnedMessageId = null;
      } else {
        const msgId = String(body.pinnedMessageId);
        const [msg] = await db
          .select({ id: messages.id })
          .from(messages)
          .where(and(eq(messages.id, msgId), eq(messages.conversationId, convId)))
          .limit(1);
        if (!msg) {
          return NextResponse.json({ error: "Сообщение не найдено" }, { status: 404 });
        }
        convUpdates.pinnedMessageId = msg.id;
      }
    }

    if (body.regenerateInvite === true) {
      if (conv.type !== "group" && conv.type !== "channel") {
        return NextResponse.json(
          { error: "Ссылки доступны только для групп и каналов" },
          { status: 400 }
        );
      }
      if (!isAdmin) {
        return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
      }
      convUpdates.inviteSlug = generateInviteSlug();
    }

    if ("avatarUrl" in body) {
      if (conv.type !== "group" && conv.type !== "channel") {
        return NextResponse.json(
          { error: "Нельзя изменить обложку этого чата" },
          { status: 400 }
        );
      }
      if (conv.type === "channel" && !isAdmin) {
        return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
      }
      if (body.avatarUrl === null || body.avatarUrl === "") {
        convUpdates.avatarUrl = null;
      } else if (typeof body.avatarUrl === "string") {
        const cleaned = body.avatarUrl.trim().split("?")[0];
        if (cleaned.startsWith("/api/uploads/") || /^https?:\/\//i.test(cleaned)) {
          convUpdates.avatarUrl = cleaned;
        }
      }
    }

    if (typeof body.title === "string" && (conv.type === "group" || conv.type === "channel")) {
      if (!isAdmin) {
        return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
      }
      const t = body.title.trim().slice(0, 80);
      if (t.length >= 2) convUpdates.title = t;
    }

    if (
      typeof body.description === "string" &&
      (conv.type === "group" || conv.type === "channel")
    ) {
      if (!isAdmin) {
        return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
      }
      convUpdates.description = body.description.trim().slice(0, 300);
    }

    // Appoint or demote administrator in channel/group (by userId or exact @username)
    if (body.setMemberRole && typeof body.setMemberRole === "object") {
      if (conv.type !== "group" && conv.type !== "channel") {
        return NextResponse.json(
          { error: "Управление ролями доступно только в группах и каналах" },
          { status: 400 }
        );
      }
      if (!isOwner) {
        return NextResponse.json(
          { error: "Назначать администраторов может только создатель" },
          { status: 403 }
        );
      }
      let targetUserId = String(body.setMemberRole.userId ?? "").trim();
      const rawUsername = String(body.setMemberRole.username ?? "")
        .trim()
        .replace(/^@+/, "")
        .toLowerCase();
      const nextRole = body.setMemberRole.role === "admin" ? "admin" : "member";

      if (!targetUserId && rawUsername) {
        const [byUname] = await db
          .select({ id: users.id, isBot: users.isBot })
          .from(users)
          .where(eq(users.username, rawUsername))
          .limit(1);
        if (!byUname || byUname.isBot) {
          return NextResponse.json(
            { error: `Пользователь @${rawUsername} не найден` },
            { status: 404 }
          );
        }
        targetUserId = byUname.id;
      }

      if (!targetUserId || targetUserId === auth.user.id) {
        return NextResponse.json({ error: "Некорректный участник" }, { status: 400 });
      }
      const [targetMem] = await db
        .select()
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            eq(conversationMembers.userId, targetUserId)
          )
        )
        .limit(1);
      if (!targetMem) {
        // If user is not subscribed yet, allow adding as admin only if their invitePrivacy === "everyone"
        if (nextRole === "admin") {
          const [targetUser] = await db
            .select({ id: users.id, invitePrivacy: users.invitePrivacy, isBot: users.isBot })
            .from(users)
            .where(eq(users.id, targetUserId))
            .limit(1);
          if (!targetUser || targetUser.isBot) {
            return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
          }
          if (targetUser.invitePrivacy !== "everyone") {
            return NextResponse.json(
              {
                error:
                  "Пользователь ещё не подписан на канал и разрешает приглашения только по ссылке. Попросите его вступить по ссылке, затем назначьте администратором.",
              },
              { status: 403 }
            );
          }
          const block = await getBlockStatus(auth.user.id, targetUser.id);
          if (block.blockedByB) {
            return NextResponse.json(
              { error: "Нельзя добавить этого пользователя" },
              { status: 403 }
            );
          }
          await db
            .insert(conversationMembers)
            .values({
              id: crypto.randomUUID(),
              conversationId: convId,
              userId: targetUser.id,
              role: "admin",
              lastReadAt: new Date(),
            })
            .onConflictDoNothing();
        } else {
          return NextResponse.json({ error: "Участник не найден" }, { status: 404 });
        }
      } else {
        if (targetMem.role === "owner") {
          return NextResponse.json(
            { error: "Нельзя изменить роль создателя" },
            { status: 400 }
          );
        }
        await db
          .update(conversationMembers)
          .set({ role: nextRole })
          .where(eq(conversationMembers.id, targetMem.id));
      }
    }

    if (typeof body.removeMemberId === "string" && body.removeMemberId.trim()) {
      if (conv.type !== "group" && conv.type !== "channel") {
        return NextResponse.json({ error: "Недоступно для этого чата" }, { status: 400 });
      }
      if (!isAdmin) {
        return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
      }
      const targetUserId = body.removeMemberId.trim();
      const [targetMem] = await db
        .select()
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            eq(conversationMembers.userId, targetUserId)
          )
        )
        .limit(1);
      if (targetMem && targetMem.role !== "owner" && (isOwner || targetMem.role === "member")) {
        await db
          .delete(conversationMembers)
          .where(eq(conversationMembers.id, targetMem.id));
      }
    }

    if (typeof body.addMemberId === "string" && body.addMemberId.trim()) {
      if (conv.type !== "group" && conv.type !== "channel") {
        return NextResponse.json(
          { error: "Нельзя добавить участника в этот чат" },
          { status: 400 }
        );
      }
      if (conv.type === "channel" && !isAdmin) {
        return NextResponse.json(
          { error: "Добавлять участников может администратор" },
          { status: 403 }
        );
      }
      const targetId = body.addMemberId.trim();
      const [targetUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, targetId))
        .limit(1);
      if (!targetUser || targetUser.isBot) {
        return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
      }

      if (targetUser.invitePrivacy !== "everyone") {
        return NextResponse.json(
          {
            error:
              "Этот пользователь разрешает приглашения только по ссылке. Отправьте ему ссылку-приглашение.",
            code: "INVITE_BY_LINK_ONLY",
          },
          { status: 403 }
        );
      }

      const block = await getBlockStatus(auth.user.id, targetUser.id);
      if (block.blockedByB) {
        return NextResponse.json(
          { error: "Нельзя добавить этого пользователя в чат" },
          { status: 403 }
        );
      }

      const [inserted] = await db
        .insert(conversationMembers)
        .values({
          id: crypto.randomUUID(),
          conversationId: convId,
          userId: targetUser.id,
          role: "member",
          lastReadAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();

      // Never spam channel feeds with join/invite system messages
      if (inserted && conv.type === "group") {
        const now = new Date();
        await db.insert(messages).values({
          id: crypto.randomUUID(),
          conversationId: convId,
          senderId: auth.user.id,
          kind: "system",
          content: `${auth.user.displayName} добавил(а) ${targetUser.displayName}`,
          reactions: {},
          createdAt: now,
          updatedAt: now,
        });
        convUpdates.lastMessageAt = now;
      }
    }

    if (Object.keys(memberUpdates).length > 0) {
      await db
        .update(conversationMembers)
        .set(memberUpdates)
        .where(eq(conversationMembers.id, membership.id));
    }

    if (Object.keys(convUpdates).length > 0) {
      await db
        .update(conversations)
        .set(convUpdates)
        .where(eq(conversations.id, convId));
    }

    return NextResponse.json({
      ok: true,
      inviteSlug: convUpdates.inviteSlug ?? conv.inviteSlug,
    });
  } catch (err) {
    console.error("PATCH /api/conversations/[id] error:", err);
    return NextResponse.json({ error: "Не удалось обновить чат" }, { status: 500 });
  }
}
