import * as webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, pushSubscriptions } from "@/db/schema";

const VAPID_PUB_KEY = "vapid_public_key";
const VAPID_PRIV_KEY = "vapid_private_key";

let cachedVapid: { publicKey: string; privateKey: string } | null = null;
let configured = false;

export async function getVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  if (cachedVapid) return cachedVapid;

  const envPub =
    process.env.VAPID_PUBLIC_KEY?.trim() ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();

  if (envPub && envPriv) {
    cachedVapid = { publicKey: envPub, privateKey: envPriv };
    return cachedVapid;
  }

  // Persist auto-generated VAPID keys in PostgreSQL so subscriptions remain valid across restarts
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [VAPID_PUB_KEY, VAPID_PRIV_KEY]));

  const pubRow = rows.find((r) => r.key === VAPID_PUB_KEY);
  const privRow = rows.find((r) => r.key === VAPID_PRIV_KEY);

  if (pubRow?.value && privRow?.value) {
    cachedVapid = { publicKey: pubRow.value, privateKey: privRow.value };
    return cachedVapid;
  }

  const generated = webpush.generateVAPIDKeys();
  const now = new Date();
  await db
    .insert(appSettings)
    .values([
      { key: VAPID_PUB_KEY, value: generated.publicKey, updatedAt: now },
      { key: VAPID_PRIV_KEY, value: generated.privateKey, updatedAt: now },
    ])
    .onConflictDoNothing();

  // Re-read in case of concurrent init
  const freshRows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [VAPID_PUB_KEY, VAPID_PRIV_KEY]));
  const finalPub = freshRows.find((r) => r.key === VAPID_PUB_KEY)?.value ?? generated.publicKey;
  const finalPriv = freshRows.find((r) => r.key === VAPID_PRIV_KEY)?.value ?? generated.privateKey;

  cachedVapid = { publicKey: finalPub, privateKey: finalPriv };
  return cachedVapid;
}

async function ensureWebPushConfigured(): Promise<boolean> {
  try {
    const keys = await getVapidKeys();
    if (!configured) {
      const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:support@madcompany.app";
      webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
      configured = true;
    }
    return true;
  } catch (err) {
    console.error("WebPush config error:", err);
    return false;
  }
}

export interface PushPayload {
  type: "message" | "call" | "giveaway" | "bot" | "test";
  title: string;
  body: string;
  tag?: string;
  url?: string;
  conversationId?: string;
  callId?: string;
  callType?: "audio" | "video";
  messageId?: string;
  requireInteraction?: boolean;
  vibrate?: number[];
}

export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, failed: 0 };

  const ok = await ensureWebPushConfigured();
  if (!ok) return { sent: 0, failed: 0 };

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, uniqueIds));

  if (subs.length === 0) return { sent: 0, failed: 0 };

  const bodyJson = JSON.stringify({
    ...payload,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    vibrate:
      payload.vibrate ??
      (payload.type === "call"
        ? [400, 200, 400, 200, 600, 250, 400, 200, 600]
        : [150, 80, 150]),
    requireInteraction: payload.requireInteraction ?? payload.type === "call",
    timestamp: Date.now(),
  });

  let sent = 0;
  let failed = 0;
  const staleIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          bodyJson,
          {
            TTL: payload.type === "call" ? 60 : 86400,
            urgency: payload.type === "call" ? "high" : "normal",
          }
        );
        sent++;
      } catch (err: unknown) {
        failed++;
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          staleIds.push(sub.id);
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await db
      .delete(pushSubscriptions)
      .where(inArray(pushSubscriptions.id, staleIds))
      .catch(() => {});
  }

  return { sent, failed };
}

export async function getUserPushCount(userId: string): Promise<number> {
  const rows = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return rows.length;
}
