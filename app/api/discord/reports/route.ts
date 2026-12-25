import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { ensureDiscordBotAutoStarted, getDiscordBotState } from "@/lib/discord-bot";
import {
  listDiscordDms,
  readDiscordMemory,
  saveDiscordBotGeminiKey,
  saveDiscordBotGroqKey,
  saveDiscordBotOpenAiKey,
} from "@/lib/discord-memory";
import {
  ensureDiscordReportSchedulerStarted,
  getOrCreateServerConfig,
  readAllReportConfigs,
  readServerIntelligenceStore,
  runServerReport,
  saveServerReportConfig,
  writeAllReportConfigs,
  writeServerIntelligenceStore,
} from "@/lib/discord-reports";
import { readSurveyStore } from "@/lib/discord-survey";

function syncApiKeysFromHeaders(req: Request) {
  const apiKey = req.headers.get("x-google-api-key")?.trim();
  const openaiKey = req.headers.get("x-openai-api-key")?.trim();
  const groqKey = req.headers.get("x-groq-api-key")?.trim();
  if (apiKey) saveDiscordBotGeminiKey(apiKey);
  if (openaiKey) saveDiscordBotOpenAiKey(openaiKey);
  if (groqKey) saveDiscordBotGroqKey(groqKey);
}

function getMergedGuildList() {
  const botState = getDiscordBotState();
  const configs = readAllReportConfigs();
  const map = new Map<string, { id: string; name: string; connected: boolean }>();
  for (const g of botState.guilds) {
    map.set(g.id, { id: g.id, name: g.name, connected: true });
  }
  for (const dm of listDiscordDms()) {
    const dmId = `dm:${dm.channelId}`;
    map.set(dmId, {
      id: dmId,
      name: `DM · ${dm.username || dm.userId}`,
      connected: botState.status === "connected",
    });
  }
  for (const cfg of Object.values(configs)) {
    if (!map.has(cfg.guildId)) {
      map.set(cfg.guildId, {
        id: cfg.guildId,
        name: cfg.guildName || cfg.guildId,
        connected: false,
      });
    }
  }
  // Also discover any saved report stores on disk even before bot connects
  const reportsDir = path.join(process.cwd(), ".doodle", "discord-reports");
  if (fs.existsSync(reportsDir)) {
    for (const file of fs.readdirSync(reportsDir)) {
      if (!file.endsWith(".json") || file === "config.json") continue;
      const isDmFile = file.startsWith("dm-");
      const rawId = file.replace(/^(server-|dm-)/, "").replace(/\.json$/, "");
      const targetId = isDmFile ? `dm:${rawId}` : rawId;
      if (!map.has(targetId)) {
        try {
          const parsed = JSON.parse(
            fs.readFileSync(path.join(reportsDir, file), "utf8"),
          ) as { guildName?: string };
          map.set(targetId, {
            id: targetId,
            name: parsed.guildName || targetId,
            connected: false,
          });
        } catch {
          // ignore corrupt file
        }
      }
    }
  }
  return Array.from(map.values());
}

export async function GET(req: Request) {
  syncApiKeysFromHeaders(req);
  ensureDiscordBotAutoStarted();
  ensureDiscordReportSchedulerStarted();

  const url = new URL(req.url);
  const requestedGuildId = url.searchParams.get("guildId")?.trim() || "";
  const guilds = getMergedGuildList();
  const configs: Record<string, ReturnType<typeof getOrCreateServerConfig>> = {};
  for (const g of guilds) {
    configs[g.id] = getOrCreateServerConfig(g.id, g.name);
  }

  const activeGuild =
    guilds.find((g) => g.id === requestedGuildId) ??
    guilds.find(
      (g) =>
        (configs[g.id]?.totalReportsGenerated ?? 0) > 0 ||
        (configs[g.id]?.totalMessagesScanned ?? 0) > 0,
    ) ??
    guilds[0] ??
    null;

  if (!activeGuild) {
    return NextResponse.json({
      botStatus: getDiscordBotState().status,
      guilds: [],
      configs,
      activeGuildId: null,
      activeStore: null,
      memoryMd: "",
      surveyData: null,
    });
  }

  const activeStore = readServerIntelligenceStore(
    activeGuild.id,
    activeGuild.name,
  );
  const memoryContext = activeGuild.id.startsWith("dm:")
    ? { channelId: activeGuild.id.slice(3), label: activeGuild.name }
    : { guildId: activeGuild.id, label: activeGuild.name };
  const memoryMd = readDiscordMemory(memoryContext);
  const surveyData = readSurveyStore(memoryContext);

  return NextResponse.json({
    botStatus: getDiscordBotState().status,
    guilds,
    configs,
    activeGuildId: activeGuild.id,
    activeStore,
    memoryMd,
    surveyData,
  });
}

export async function POST(req: Request) {
  syncApiKeysFromHeaders(req);
  ensureDiscordBotAutoStarted();
  ensureDiscordReportSchedulerStarted();

  const body = (await req.json().catch(() => ({}))) as {
    action?:
      | "save-config"
      | "run-now"
      | "update-member"
      | "delete-member"
      | "toggle-opt-out"
      | "delete-report"
      | "clear-server-data";
    guildId?: string;
    guildName?: string;
    enabled?: boolean;
    intervalMinutes?: number;
    model?: string;
    userId?: string;
    userNotes?: string;
    displayName?: string;
    reportId?: string;
  };

  const guildId = body.guildId?.trim();
  if (!guildId) {
    return NextResponse.json(
      { ok: false, error: "guildId is required" },
      { status: 400 },
    );
  }

  if (body.action === "save-config") {
    const config = saveServerReportConfig({
      guildId,
      guildName: body.guildName,
      enabled: body.enabled,
      intervalMinutes: body.intervalMinutes,
      model: body.model,
    });
    return NextResponse.json({ ok: true, config });
  }

  if (body.action === "run-now") {
    const result = await runServerReport(guildId, { force: true });
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  }

  if (body.action === "update-member" && body.userId) {
    const store = readServerIntelligenceStore(guildId, body.guildName);
    const member = store.members[body.userId];
    if (!member) {
      return NextResponse.json(
        { ok: false, error: "Member not found" },
        { status: 404 },
      );
    }
    if (typeof body.userNotes === "string") member.userNotes = body.userNotes;
    if (typeof body.displayName === "string" && body.displayName.trim()) {
      member.displayName = body.displayName.trim();
    }
    member.lastUpdatedAt = new Date().toISOString();
    store.updatedAt = member.lastUpdatedAt;
    writeServerIntelligenceStore(store);
    return NextResponse.json({ ok: true, store });
  }

  if (body.action === "toggle-opt-out" && body.userId) {
    const store = readServerIntelligenceStore(guildId, body.guildName);
    const member = store.members[body.userId];
    if (!member) {
      return NextResponse.json(
        { ok: false, error: "Member not found" },
        { status: 404 },
      );
    }
    member.optedOut = !member.optedOut;
    member.lastUpdatedAt = new Date().toISOString();
    store.updatedAt = member.lastUpdatedAt;
    writeServerIntelligenceStore(store);
    return NextResponse.json({ ok: true, store });
  }

  if (body.action === "delete-member" && body.userId) {
    const store = readServerIntelligenceStore(guildId, body.guildName);
    delete store.members[body.userId];
    store.relationshipEdges = store.relationshipEdges.filter(
      (e) => e.sourceId !== body.userId && e.targetId !== body.userId,
    );
    store.groupOverview.activeMembersCount = Object.keys(store.members).length;
    store.updatedAt = new Date().toISOString();
    writeServerIntelligenceStore(store);
    return NextResponse.json({ ok: true, store });
  }

  if (body.action === "delete-report" && body.reportId) {
    const store = readServerIntelligenceStore(guildId, body.guildName);
    store.reports = store.reports.filter((r) => r.id !== body.reportId);
    store.updatedAt = new Date().toISOString();
    writeServerIntelligenceStore(store);
    return NextResponse.json({ ok: true, store });
  }

  if (body.action === "clear-server-data") {
    const configs = readAllReportConfigs();
    if (configs[guildId]) {
      configs[guildId] = {
        ...configs[guildId]!,
        channelCursors: {},
        totalMessagesScanned: 0,
        totalReportsGenerated: 0,
        lastRunAt: null,
        lastStatus: "idle",
        lastError: null,
      };
      writeAllReportConfigs(configs);
    }
    const emptyStore = readServerIntelligenceStore("__empty__", body.guildName);
    emptyStore.guildId = guildId;
    writeServerIntelligenceStore(emptyStore);
    return NextResponse.json({
      ok: true,
      store: emptyStore,
      config: configs[guildId] ?? getOrCreateServerConfig(guildId),
    });
  }

  return NextResponse.json(
    { ok: false, error: "Unsupported action" },
    { status: 400 },
  );
}
