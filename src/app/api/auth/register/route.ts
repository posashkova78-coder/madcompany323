import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { accountCodes, users } from "@/db/schema";
import {
  BOT_OWNER_USERNAME,
  computeCodeFingerprint,
  createSessionForUser,
  DEVICE_ACCOUNT_LIMIT,
  generateAccountCode,
  hashAccountCode,
  isValidUsername,
  normalizeUsername,
  pickAvatarColor,
  serializeInviteCodeMeta,
  serializeUser,
  setSmartSessionCookie,
} from "@/lib/auth";
import { ensureSystemBot, findOrCreateDirectWithBot, SYSTEM_BOT_USERNAME } from "@/lib/bot";
import { ensureSavedConversation } from "@/lib/messenger-queries";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  try {
    await ensureSystemBot().catch(() => {});
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }

    const displayName = String(body.displayName ?? "").trim();
    const username = normalizeUsername(String(body.username ?? ""));
    const rawDeviceId = String(body.deviceId ?? "").trim();
    const deviceId = UUID_RE.test(rawDeviceId) ? rawDeviceId : null;

    if (displayName.length < 2 || displayName.length > 60) {
      return NextResponse.json(
        { error: "Ник должен содержать от 2 до 60 символов" },
        { status: 400 }
      );
    }

    if (!isValidUsername(username)) {
      return NextResponse.json(
        { error: "Юзернейм: латиница (a–z), цифры и _ (от 3 до 28 символов)" },
        { status: 400 }
      );
    }

    if (username === SYSTEM_BOT_USERNAME) {
      return NextResponse.json(
        { error: "Этот юзернейм зарезервирован для системного бота" },
        { status: 409 }
      );
    }

    if (deviceId) {
      const [devRow] = await db
        .select({ value: count() })
        .from(users)
        .where(
          and(
            eq(users.deviceId, deviceId),
            eq(users.isShadow, false),
            eq(users.isBot, false)
          )
        );
      if (Number(devRow?.value ?? 0) >= DEVICE_ACCOUNT_LIMIT) {
        return NextResponse.json(
          {
            error: `На этом устройстве уже создано ${DEVICE_ACCOUNT_LIMIT} аккаунта. Войдите по сохранённому коду.`,
          },
          { status: 403 }
        );
      }
    }

    const [existing] = await db
      .select({ id: users.id, isShadow: users.isShadow })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        {
          error: existing.isShadow
            ? "Этот юзернейм принадлежит аккаунту из предыдущей версии — войдите по старому коду"
            : "Этот юзернейм уже занят",
        },
        { status: 409 }
      );
    }

    const [totalRow] = await db
      .select({ value: count() })
      .from(users)
      .where(and(eq(users.isShadow, false), eq(users.isBot, false)));
    const isFounder = Number(totalRow?.value ?? 0) === 0;
    const isOwner = username === BOT_OWNER_USERNAME;

    const userId = crypto.randomUUID();
    const now = new Date();
    const oneTimeInviteCode = generateAccountCode();
    const codeHash = hashAccountCode(oneTimeInviteCode);
    const fingerprint = computeCodeFingerprint(oneTimeInviteCode);

    const [createdUser] = await db
      .insert(users)
      .values({
        id: userId,
        username,
        displayName,
        roleTitle: isOwner ? "Владелец MC: MadCompany" : isFounder ? "Основатель" : "Участник",
        bio: "",
        avatarColor: pickAvatarColor(username),
        nameFont: "default",
        status: "online",
        allowCalls: true,
        isFounder: isFounder || isOwner,
        isPremium: isOwner,
        isBot: false,
        isShadow: false,
        deviceId,
        lastSeenAt: now,
        createdAt: now,
      })
      .returning();

    const [createdCode] = await db
      .insert(accountCodes)
      .values({
        id: crypto.randomUUID(),
        userId,
        codeHash,
        fingerprint,
        isLegacyMigrated: false,
        createdAt: now,
        usedAt: now,
      })
      .returning();

    await Promise.all([
      findOrCreateDirectWithBot(userId, { ensureWelcome: true }),
      ensureSavedConversation(userId),
    ]);
    const { token } = await createSessionForUser(userId);

    const res = NextResponse.json(
      {
        user: serializeUser(createdUser),
        sessionToken: token,
        inviteCodeMeta: serializeInviteCodeMeta(createdCode),
        oneTimeInviteCode,
      },
      { status: 201 }
    );
    setSmartSessionCookie(res, token, req);
    return res;
  } catch (err) {
    console.error("POST /api/auth/register error:", err);
    return NextResponse.json(
      { error: "Не удалось создать аккаунт" },
      { status: 500 }
    );
  }
}
