export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { ensureDiscordBotAutoStarted } = await import("@/lib/discord-bot");
    ensureDiscordBotAutoStarted();
    const { ensureDiscordReportSchedulerStarted } = await import(
      "@/lib/discord-reports"
    );
    ensureDiscordReportSchedulerStarted();
  }
}
