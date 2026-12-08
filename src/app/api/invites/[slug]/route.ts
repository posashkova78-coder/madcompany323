import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, conversations, messages } from "@/db/schema";
import { getAuthFromRequest, unauthorizedResponse } from "@/lib/auth";
import {
  fetchLegacyInvite,
  joinAndImportLegacyInvite,
  syncSingleLegacyConversation,
} from "@/lib/legacy-bridge";

export const dynamic = "force-dynamic";

const SLUG_RE = /^[a-z0-9_-]{4,32}$/;

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { slug: rawSlug } = await context.params;
  const slug = rawSlug.trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ error: "Некорректная ссылка" }, { status: 400 });
  }

  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.inviteSlug, slug))
      .limit(1);

    if (!conv || (conv.type !== "group" && conv.type !== "channel")) {
      // Fallback: check legacy server if caller has an active legacy session
      if (auth.legacyToken) {
        const legacyInvite = await fetchLegacyInvite(slug, auth.legacyToken);
        if (legacyInvite) {
          return NextResponse.json({ invite: legacyInvite });
        }
      }
      return NextResponse.json(
        { error: "Приглашение не найдено или ссылка устарела" },
        { status: 404 }
      );
    }

    const [cnt] = await db
      .select({ value: count() })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conv.id));

    const [myMem] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, conv.id),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    return NextResponse.json({
      invite: {
        conversationId: conv.id,
        type: conv.type as "group" | "channel",
        title: conv.title,
        description: conv.description ?? "",
        avatarUrl: conv.avatarUrl ?? null,
        avatarColor: conv.avatarColor || "#C8FF00",
        memberCount: Math.max(Number(cnt?.value ?? 0), conv.legacyMemberCount ?? 0),
        isMember: Boolean(myMem),
      },
    });
  } catch (err) {
    console.error("GET /api/invites/[slug] error:", err);
    return NextResponse.json({ error: "Ошибка проверки ссылки" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await getAuthFromRequest(req, true);
  if (!auth) return unauthorizedResponse();

  const { slug: rawSlug } = await context.params;
  const slug = rawSlug.trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ error: "Некорректная ссылка" }, { status: 400 });
  }

  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.inviteSlug, slug))
      .limit(1);

    if (!conv || (conv.type !== "group" && conv.type !== "channel")) {
      if (auth.legacyToken) {
        const importedId = await joinAndImportLegacyInvite(
          slug,
          auth.user.id,
          auth.user.legacyId,
          auth.legacyToken
        );
        if (importedId) {
          return NextResponse.json({ conversationId: importedId });
        }
      }
      return NextResponse.json(
        { error: "Приглашение не найдено или ссылка устарела" },
        { status: 404 }
      );
    }

    const [inserted] = await db
      .insert(conversationMembers)
      .values({
        id: crypto.randomUUID(),
        conversationId: conv.id,
        userId: auth.user.id,
        role: "member",
        lastReadAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    if (inserted && conv.type === "group") {
      const now = new Date();
      await db.insert(messages).values({
        id: crypto.randomUUID(),
        conversationId: conv.id,
        senderId: auth.user.id,
        kind: "system",
        content: `${auth.user.displayName} присоединился(лась) по ссылке`,
        reactions: {},
        createdAt: now,
        updatedAt: now,
      });
      await db
        .update(conversations)
        .set({ lastMessageAt: now })
        .where(eq(conversations.id, conv.id));
    }

    if (conv.legacyId && auth.legacyToken) {
      await syncSingleLegacyConversation(
        conv.id,
        conv.legacyId,
        conv.type,
        auth.user.id,
        auth.legacyToken
      ).catch(() => {});
    }

    return NextResponse.json({ conversationId: conv.id });
  } catch (err) {
    console.error("POST /api/invites/[slug] error:", err);
    return NextResponse.json({ error: "Не удалось вступить" }, { status: 500 });
  }
}
