import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, count, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { accountCodes, sessions, users } from "@/db/schema";
import { normalizeNameColor, normalizeNameFont } from "@/lib/text-format";
import type { InviteCodeMeta, PublicUser, UserStatus } from "@/lib/types";

export const SESSION_COOKIE_NAME = "mc_session";
export const DEVICE_ACCOUNT_LIMIT = 2;
export const BOT_OWNER_USERNAME = "madcompany";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 60; // 60 days
const ONLINE_WINDOW_MS = 90_000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9_]{3,28}$/.test(username);
}

export function isBotOwnerUser(
  user: { username: string; isBot?: boolean; isShadow?: boolean } | null | undefined
): boolean {
  if (!user || user.isBot || user.isShadow) return false;
  return user.username.trim().toLowerCase() === BOT_OWNER_USERNAME;
}

export function isUserPremiumActive(row: {
  username: string;
  isPremium: boolean;
  premiumUntil?: Date | null;
}): boolean {
  if (row.username.toLowerCase() === BOT_OWNER_USERNAME) return true;
  if (!row.isPremium) return false;
  if (row.premiumUntil && new Date(row.premiumUntil).getTime() < Date.now()) {
    return false;
  }
  return true;
}

export function normalizeAccountCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!cleaned) return "";
  const body = cleaned.startsWith("MC") ? cleaned.slice(2, 14) : cleaned.slice(0, 12);
  if (body.length === 12) {
    return `MC-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
  }
  return raw.trim().toUpperCase();
}

export function generateAccountCode(): string {
  const bytes = crypto.randomBytes(12);
  let chars = "";
  for (let i = 0; i < 12; i++) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `MC-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function hashAccountCode(code: string): string {
  const normalized = normalizeAccountCode(code);
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(normalized, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyAccountCode(code: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  if (keyBuf.length !== 64) return false;

  const candidates = Array.from(
    new Set([normalizeAccountCode(code), code.trim().toUpperCase()])
  );
  for (const candidate of candidates) {
    const derived = crypto.scryptSync(candidate, salt, 64);
    if (derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf)) {
      return true;
    }
  }
  return false;
}

export function computeCodeFingerprint(code: string): string {
  const normalized = normalizeAccountCode(code);
  const hex = crypto.createHash("sha256").update(`mc-fp:${normalized}`).digest("hex");
  return `${hex.slice(0, 4)}:${hex.slice(4, 8)}:${hex.slice(8, 12)}`.toUpperCase();
}

export function generateInviteSlug(): string {
  const bytes = crypto.randomBytes(8).toString("hex").slice(0, 10);
  return `mc_${bytes}`;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getEncryptionKey(): Buffer {
  const secret =
    process.env.SESSION_SECRET ||
    process.env.DATABASE_URL ||
    "mc-madcompany-local-fallback-key";
  return crypto.createHash("sha256").update(`mc-legacy-enc:${secret}`).digest();
}

export function encryptSecret(plain: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

export function decryptSecret(encoded: string | null | undefined): string | null {
  if (!encoded) return null;
  try {
    const parts = encoded.split(".");
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, encB64] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivB64, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(encB64, "base64url")),
      decipher.final(),
    ]);
    return dec.toString("utf8");
  } catch {
    return null;
  }
}

export const AVATAR_COLORS = [
  "#C8FF00",
  "#22E58B",
  "#8B7CFF",
  "#38BDF8",
  "#FF7A59",
  "#F472B6",
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function serializeUser(row: typeof users.$inferSelect): PublicUser {
  const lastSeenMs = row.lastSeenAt ? new Date(row.lastSeenAt).getTime() : 0;
  const isRecentlyActive = row.isBot || Date.now() - lastSeenMs < ONLINE_WINDOW_MS;
  let effectiveStatus: UserStatus = "offline";
  if (row.isBot) {
    effectiveStatus = "online";
  } else if (isRecentlyActive) {
    if (row.status === "away" || row.status === "busy" || row.status === "online") {
      effectiveStatus = row.status;
    } else {
      effectiveStatus = "online";
    }
  }
  const premiumActive = isUserPremiumActive(row);
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    roleTitle: row.roleTitle ?? "",
    bio: row.bio ?? "",
    statusEmoji: row.statusEmoji ?? null,
    avatarUrl: row.avatarUrl ?? null,
    avatarColor: row.avatarColor || "#C8FF00",
    nameFont: premiumActive ? normalizeNameFont(row.nameFont) : "default",
    nameColor: premiumActive ? normalizeNameColor(row.nameColor) : null,
    status: effectiveStatus,
    allowCalls: row.isBot ? false : row.allowCalls,
    invitePrivacy: row.invitePrivacy === "everyone" ? "everyone" : "link",
    isFounder: row.isFounder,
    isPremium: premiumActive,
    premiumUntil: row.premiumUntil ? new Date(row.premiumUntil).toISOString() : null,
    isBot: row.isBot,
    isBotOwner: isBotOwnerUser(row),
    isBlockedFromBot: row.isBlockedFromBot,
    isOnline: effectiveStatus !== "offline",
    lastSeenAt: new Date(row.lastSeenAt).toISOString(),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export function serializeInviteCodeMeta(
  row: typeof accountCodes.$inferSelect | null | undefined
): InviteCodeMeta | null {
  if (!row) return null;
  return {
    fingerprint: row.fingerprint,
    createdAt: new Date(row.createdAt).toISOString(),
    usedAt: row.usedAt ? new Date(row.usedAt).toISOString() : null,
    isLegacyMigrated: row.isLegacyMigrated,
  };
}

export function setSmartSessionCookie(
  res: NextResponse,
  token: string,
  req?: Request
): void {
  let isHttps = false;
  if (req) {
    const proto = req.headers.get("x-forwarded-proto");
    if (proto === "https") isHttps = true;
    else if (req.url.startsWith("https://")) isHttps = true;
  }
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: isHttps,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function createSessionForUser(
  userId: string,
  legacyToken?: string | null
): Promise<{ token: string; sessionId: string }> {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    id: sessionId,
    tokenHash,
    userId,
    legacyTokenEnc: legacyToken ? encryptSecret(legacyToken) : null,
    expiresAt,
  });

  return { token, sessionId };
}

export function extractRequestToken(req: Request): string | null {
  const headerToken = req.headers.get("x-mc-session")?.trim();
  if (headerToken && headerToken.length >= 16) return headerToken;

  try {
    const url = new URL(req.url);
    const queryToken = url.searchParams.get("st")?.trim();
    if (queryToken && queryToken.length >= 16) return queryToken;
  } catch {
    // ignore URL parse error
  }

  const cookieHeader = req.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      const val = decodeURIComponent(trimmed.slice(SESSION_COOKIE_NAME.length + 1)).trim();
      if (val.length >= 16) return val;
    }
  }

  return null;
}

export interface AuthContext {
  user: typeof users.$inferSelect;
  publicUser: PublicUser;
  session: typeof sessions.$inferSelect;
  token: string;
  legacyToken: string | null;
}

export async function resolveAuthFromToken(
  token: string | null,
  touchPresence = true
): Promise<AuthContext | null> {
  if (!token || token.length < 16) return null;
  const tokenHash = hashSessionToken(token);
  const now = new Date();

  const rows = await db
    .select({
      session: sessions,
      user: users,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  if (rows.length === 0) return null;
  const { session, user } = rows[0];

  let updatedUser = user;
  if (touchPresence && !user.isBot) {
    const lastSeen = user.lastSeenAt ? new Date(user.lastSeenAt).getTime() : 0;
    if (Date.now() - lastSeen > 20_000) {
      await db
        .update(users)
        .set({ lastSeenAt: now })
        .where(eq(users.id, user.id))
        .catch(() => {});
      updatedUser = { ...user, lastSeenAt: now };
    }
  }

  return {
    user: updatedUser,
    publicUser: serializeUser(updatedUser),
    session,
    token,
    legacyToken: decryptSecret(session.legacyTokenEnc),
  };
}

export async function getAuthFromRequest(
  req: Request,
  touchPresence = true
): Promise<AuthContext | null> {
  const token = extractRequestToken(req);
  return resolveAuthFromToken(token, touchPresence);
}

export async function getServerAuth(): Promise<AuthContext | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value?.trim() ?? null;
    return resolveAuthFromToken(token, false);
  } catch {
    return null;
  }
}

export async function getNetworkMemberCount(): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.isBot, false));
  return Number(row?.value ?? 0);
}

export function unauthorizedResponse(): NextResponse {
  return NextResponse.json({ error: "Требуется авторизация" }, { status: 401 });
}
