import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { DEVICE_ACCOUNT_LIMIT, getNetworkMemberCount } from "@/lib/auth";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    let deviceId = url.searchParams.get("deviceId")?.trim() ?? "";
    if (!deviceId || !UUID_RE.test(deviceId)) {
      const cookieHeader = req.headers.get("cookie") ?? "";
      for (const part of cookieHeader.split(";")) {
        const trimmed = part.trim();
        if (trimmed.startsWith("mc_device_id=")) {
          const val = decodeURIComponent(trimmed.slice("mc_device_id=".length)).trim();
          if (UUID_RE.test(val)) {
            deviceId = val;
            break;
          }
        }
      }
    }

    const registeredCount = await getNetworkMemberCount();
    let deviceAccountCount = 0;

    if (deviceId && UUID_RE.test(deviceId)) {
      const [row] = await db
        .select({ value: count() })
        .from(users)
        .where(and(eq(users.deviceId, deviceId), eq(users.isShadow, false)));
      deviceAccountCount = Number(row?.value ?? 0);
    }

    return NextResponse.json({
      registeredCount,
      deviceAccountCount,
      deviceAccountLimit: DEVICE_ACCOUNT_LIMIT,
    });
  } catch (err) {
    console.error("GET /api/auth/status error:", err);
    return NextResponse.json(
      { registeredCount: 0, deviceAccountCount: 0, deviceAccountLimit: DEVICE_ACCOUNT_LIMIT },
      { status: 500 }
    );
  }
}
