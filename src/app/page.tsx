import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accountCodes } from "@/db/schema";
import {
  getNetworkMemberCount,
  getServerAuth,
  serializeInviteCodeMeta,
} from "@/lib/auth";
import { getUserConversations } from "@/lib/messenger-queries";
import type { ConversationDTO } from "@/lib/types";
import { MessengerApp } from "@/components/MessengerApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialUser = null;
  let initialInviteCodeMeta = null;
  let initialNetworkMemberCount = 0;
  let initialHasLegacyLink = false;
  let initialConversations: ConversationDTO[] = [];

  try {
    const auth = await getServerAuth();
    if (auth) {
      initialUser = auth.publicUser;
      initialHasLegacyLink = Boolean(auth.legacyToken && auth.user.legacyId);
      const [[codeRow], memberCount, convs] = await Promise.all([
        db
          .select()
          .from(accountCodes)
          .where(eq(accountCodes.userId, auth.user.id))
          .limit(1),
        getNetworkMemberCount(),
        getUserConversations(auth.user.id, { ensureDefaults: true }),
      ]);
      initialInviteCodeMeta = serializeInviteCodeMeta(codeRow);
      initialNetworkMemberCount = memberCount;
      initialConversations = convs;
    }
  } catch {
    // Gracefully render AuthScreen if DB is still bootstrapping
  }

  return (
    <MessengerApp
      initialUser={initialUser}
      initialInviteCodeMeta={initialInviteCodeMeta}
      initialNetworkMemberCount={initialNetworkMemberCount}
      initialHasLegacyLink={initialHasLegacyLink}
      initialConversations={initialConversations}
    />
  );
}
