export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureGiveawayScheduler } = await import("@/lib/giveaways");
    const { ensureScheduledPostsScheduler } = await import("@/lib/scheduled-posts");
    const { ensureSystemBot } = await import("@/lib/bot");
    ensureGiveawayScheduler();
    ensureScheduledPostsScheduler();
    void ensureSystemBot().catch(() => {});
  }
}
