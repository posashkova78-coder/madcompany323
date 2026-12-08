import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accountCodes, users } from "@/db/schema";
import {
  computeCodeFingerprint,
  createSessionForUser,
  hashAccountCode,
  isValidUsername,
  normalizeAccountCode,
  normalizeUsername,
  serializeInviteCodeMeta,
  serializeUser,
  setSmartSessionCookie,
  verifyAccountCode,
} from "@/lib/auth";
import {
  fetchAndCacheLegacyUpload,
  getLegacyOrigin,
  syncLegacyAccountData,
  tryLegacyLogin,
  upsertLegacyUser,
} from "@/lib/legacy-bridge";
import { findOrCreateDirectWithBot } from "@/lib/bot";
import { ensureSavedConversation } from "@/lib/messenger-queries";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const username = normalizeUsername(String(body.username ?? ""));
    const rawCode = String(body.code ?? "").trim();
    const normalizedCode = normalizeAccountCode(rawCode);

    if (!isValidUsername(username) || normalizedCode.length < 6) {
      return NextResponse.json(
        { error: "Введите юзернейм и код аккаунта формата MC-XXXX-XXXX-XXXX" },
        { status: 400 }
      );
    }

    // 1. Check local PostgreSQL user & stored code hash first
    const [localUser] = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (localUser && !localUser.isShadow) {
      const [codeRow] = await db
        .select()
        .from(accountCodes)
        .where(eq(accountCodes.userId, localUser.id))
        .limit(1);

      if (codeRow && verifyAccountCode(rawCode, codeRow.codeHash)) {
        const now = new Date();
        const [updatedCode] = await db
          .update(accountCodes)
          .set({ usedAt: now })
          .where(eq(accountCodes.id, codeRow.id))
          .returning();
        const [updatedUser] = await db
          .update(users)
          .set({ status: "online", lastSeenAt: now })
          .where(eq(users.id, localUser.id))
          .returning();

        // If user is a legacy-migrated account, attempt a quick non-blocking legacy session link
        // so lazy uploads / manual re-sync continue to work smoothly.
        let refreshedLegacyToken: string | null = null;
        if (localUser.legacyId && getLegacyOrigin()) {
          const leg = await tryLegacyLogin(username, normalizedCode, 4_000).catch(() => null);
          if (leg?.ok) refreshedLegacyToken = leg.sessionToken;
        }

        const { token, sessionId } = await createSessionForUser(
          localUser.id,
          refreshedLegacyToken
        );

        if (refreshedLegacyToken && localUser.legacyId) {
          // Pull any newer messages from previous version in background
          void syncLegacyAccountData(
            localUser.id,
            localUser.legacyId,
            refreshedLegacyToken,
            sessionId
          ).catch(() => {});
        }

        const res = NextResponse.json({
          user: serializeUser(updatedUser ?? localUser),
          sessionToken: token,
          inviteCodeMeta: serializeInviteCodeMeta(updatedCode ?? codeRow),
        });
        setSmartSessionCookie(res, token, req);
        return res;
      }

      // If this user is a purely local user and code didn't match, deny without overwriting
      return NextResponse.json(
        { error: "Неверный юзернейм или код аккаунта" },
        { status: 401 }
      );
    }

    // 2. Not yet registered locally (or is a shadow profile imported from a shared chat):
    // Verify old code directly against the previous MC: MadCompany server and migrate!
    const legacyResult = await tryLegacyLogin(username, normalizedCode);
    if (!legacyResult.ok) {
      // Also try raw code if formatting differed
      const altResult =
        rawCode.toUpperCase() !== normalizedCode
          ? await tryLegacyLogin(username, rawCode.toUpperCase())
          : legacyResult;

      if (!altResult.ok) {
        return NextResponse.json(
          {
            error:
              altResult.error ||
              (altResult.unreachable
                ? "Неверный юзернейм или код (предыдущий сервер временно недоступен)"
                : "Неверный юзернейм или код аккаунта"),
          },
          { status: 401 }
        );
      }
      return await completeLegacyMigration(req, altResult, normalizedCode);
    }

    return await completeLegacyMigration(req, legacyResult, normalizedCode);
  } catch (err) {
    console.error("POST /api/auth/login error:", err);
    return NextResponse.json({ error: "Ошибка при входе" }, { status: 500 });
  }
}

async function completeLegacyMigration(
  req: Request,
  legacyResult: Extract<Awaited<ReturnType<typeof tryLegacyLogin>>, { ok: true }>,
  normalizedCode: string
) {
  const migratedUser = await upsertLegacyUser(legacyResult.user, {
    isPrimaryLogin: true,
  });

  if (!migratedUser) {
    return NextResponse.json(
      { error: "Не удалось перенести профиль из предыдущей версии" },
      { status: 500 }
    );
  }

  const now = new Date();
  const codeHash = hashAccountCode(normalizedCode);
  const fingerprint =
    legacyResult.inviteCodeMeta?.fingerprint?.trim() ||
    computeCodeFingerprint(normalizedCode);
  const issuedAt = legacyResult.inviteCodeMeta?.createdAt
    ? new Date(legacyResult.inviteCodeMeta.createdAt)
    : now;

  // Store scrypt hash of old code locally so future logins always work
  const [existingCode] = await db
    .select()
    .from(accountCodes)
    .where(eq(accountCodes.userId, migratedUser.id))
    .limit(1);

  let codeRow: typeof accountCodes.$inferSelect;
  if (existingCode) {
    const [upd] = await db
      .update(accountCodes)
      .set({
        codeHash,
        fingerprint,
        isLegacyMigrated: true,
        usedAt: now,
      })
      .where(eq(accountCodes.id, existingCode.id))
      .returning();
    codeRow = upd;
  } else {
    const [ins] = await db
      .insert(accountCodes)
      .values({
        id: crypto.randomUUID(),
        userId: migratedUser.id,
        codeHash,
        fingerprint,
        isLegacyMigrated: true,
        createdAt: Number.isNaN(issuedAt.getTime()) ? now : issuedAt,
        usedAt: now,
      })
      .returning();
    codeRow = ins;
  }

  const { token, sessionId } = await createSessionForUser(
    migratedUser.id,
    legacyResult.sessionToken
  );

  // Cache user's own avatar immediately if hosted in /api/uploads/
  if (migratedUser.avatarUrl?.startsWith("/api/uploads/")) {
    const uploadId = migratedUser.avatarUrl.slice("/api/uploads/".length).split("?")[0];
    await fetchAndCacheLegacyUpload(
      uploadId,
      legacyResult.sessionToken,
      migratedUser.id
    ).catch(() => {});
  }

  // Sync user's chats, channels, messages, reactions, polls, comments, and contacts
  // Wait up to 16s for full initial import; if huge, remaining batches continue cleanly in background.
  const legacyUserId = String(legacyResult.user.id ?? migratedUser.legacyId ?? "");
  let syncStats = null;
  if (legacyUserId) {
    const syncPromise = syncLegacyAccountData(
      migratedUser.id,
      legacyUserId,
      legacyResult.sessionToken,
      sessionId
    ).catch((e) => {
      console.error("Legacy sync error:", e);
      return null;
    });

    syncStats = await Promise.race([
      syncPromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 16_000)),
    ]);
  }

  // Ensure bot DM (with Premium welcome message) and personal Saved Messages exist
  await Promise.all([
    findOrCreateDirectWithBot(migratedUser.id, { ensureWelcome: true }),
    ensureSavedConversation(migratedUser.id),
  ]);

  const res = NextResponse.json({
    user: serializeUser(migratedUser),
    sessionToken: token,
    inviteCodeMeta: serializeInviteCodeMeta(codeRow),
    migratedFromLegacy: true,
    syncStats,
  });
  setSmartSessionCookie(res, token, req);
  return res;
}
