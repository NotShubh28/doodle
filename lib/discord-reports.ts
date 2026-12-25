import fs from "node:fs";
import path from "node:path";
import {
  discordFetch,
  getConfiguredDiscordToken,
  getDiscordBotState,
  runConfiguredAiPrompt,
} from "@/lib/discord-bot";
import {
  appendDiscordMemory,
  getDiscordBotModel,
  readDiscordMemory,
  type DiscordMemoryContext,
} from "@/lib/discord-memory";
import { readSurveyStore, type SurveyStore } from "@/lib/discord-survey";

const STORE_DIR = path.join(process.cwd(), ".doodle");
const REPORTS_DIR = path.join(STORE_DIR, "discord-reports");
const CONFIG_PATH = path.join(REPORTS_DIR, "config.json");

export type ConfidenceLevel = "High" | "Medium" | "Low";

export interface ServerReportConfig {
  guildId: string;
  guildName: string;
  enabled: boolean;
  intervalMinutes: number;
  model: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: "idle" | "running" | "success" | "error";
  lastError: string | null;
  channelCursors: Record<string, string>;
  channelNames: Record<string, string>;
  totalMessagesScanned: number;
  totalReportsGenerated: number;
}

export interface PsychologicalIndicators {
  communicationConfidence: string;
  emotionalExpression: string;
  empathyAndAcknowledgement: string;
  conflictResolution: string;
  decisionMaking: string;
  cooperation: string;
  humourAndSarcasm: string;
  discussionParticipation: string;
  disagreementResponse: string;
  conversationalConsistency: string;
  communicationPreferences: string;
}

export interface MemberInteractionPartner {
  targetId: string;
  targetName: string;
  strength: number;
  dynamic: string;
}

export interface MemberIntelligenceProfile {
  userId: string;
  username: string;
  displayName: string;
  optedOut?: boolean;
  communicationStyles: string[];
  socialRoles: string[];
  psychologicalIndicators: PsychologicalIndicators;
  frequentlyDiscussedTopics: string[];
  interactionPartners: MemberInteractionPartner[];
  participationTrend: string;
  temporaryVsConsistent: {
    consistentPatterns: string[];
    temporaryBehaviors: string[];
  };
  recentContext: string;
  lastUpdatedAt: string;
  messageCount: number;
  userNotes?: string;
}

export interface RelationshipEdge {
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  weight: number;
  dynamic: string;
  topics: string[];
}

export interface BehaviouralTimelineEntry {
  id: string;
  timestamp: string;
  periodLabel: string;
  title: string;
  summary: string;
  detectedChanges: string[];
  evidence: string[];
  confidence: ConfidenceLevel;
}

export interface ResearchLogEntry {
  id: string;
  timestamp: string;
  type: "hypothesis" | "discovery" | "revision" | "contradiction";
  statement: string;
  status: "supported" | "evaluating" | "revised" | "insufficient_evidence";
  confidence: ConfidenceLevel;
  evidence: string[];
  limitations: string;
}

export interface StructuredBehaviouralInsight {
  title: string;
  category:
    | "human_behaviour"
    | "psychological_pattern"
    | "group_dynamics"
    | "conversation_intelligence";
  targetMember: string;
  observation: string;
  pattern: string;
  evidence: string[];
  possibleInterpretation: string;
  confidence: ConfidenceLevel;
  alternativeExplanations: string[];
  historicalComparison: string;
  limitations: string;
}

export interface SocialIntelligenceReport {
  id: string;
  createdAt: string;
  guildId: string;
  guildName: string;
  modelUsed: string;
  newMessagesCount: number;
  channelsScanned: Array<{
    channelId: string;
    channelName: string;
    messageCount: number;
  }>;
  executiveSummary: string;
  insights: StructuredBehaviouralInsight[];
  conversationIntelligence: {
    ongoingDiscussions: string[];
    insideJokesAndReferences: string[];
    repeatedQuestions: string[];
    misunderstandings: string[];
  };
  limitations: string;
}

export interface GroupOverviewData {
  summary: string;
  totalMessagesAnalyzed: number;
  activeMembersCount: number;
  participationTrend: string;
  dominantTopics: Array<{
    topic: string;
    frequency: number;
    sentiment: string;
    trend: string;
  }>;
  subcommunities: Array<{
    name: string;
    members: string[];
    sharedInterests: string[];
  }>;
  groupDynamicsSummary: string;
  recurringMisunderstandings: string[];
  collaborationPatterns: string[];
}

export interface ServerSocialIntelligenceStore {
  guildId: string;
  guildName: string;
  updatedAt: string;
  groupOverview: GroupOverviewData;
  members: Record<string, MemberIntelligenceProfile>;
  relationshipEdges: RelationshipEdge[];
  timeline: BehaviouralTimelineEntry[];
  researchLog: ResearchLogEntry[];
  reports: SocialIntelligenceReport[];
  survey?: SurveyStore;
}

interface DiscordChannel {
  id: string;
  name?: string;
  type: number;
  position?: number;
}

interface DiscordMessage {
  id: string;
  channel_id: string;
  content: string;
  timestamp: string;
  author: {
    id: string;
    username: string;
    global_name?: string | null;
    bot?: boolean;
  };
  referenced_message?: {
    id: string;
    content?: string;
    author?: {
      id: string;
      username: string;
      global_name?: string | null;
    };
  } | null;
}

const g = globalThis as typeof globalThis & {
  __doodleReportSchedulerTimer?: ReturnType<typeof setInterval>;
  __doodleReportRunningGuilds?: Set<string>;
};

function getRunningGuilds(): Set<string> {
  if (!g.__doodleReportRunningGuilds) {
    g.__doodleReportRunningGuilds = new Set();
  }
  return g.__doodleReportRunningGuilds;
}

function ensureReportsDir() {
  if (!fs.existsSync(STORE_DIR)) {
    fs.mkdirSync(STORE_DIR, { recursive: true });
  }
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function parseReportTarget(targetId: string, label?: string): {
  isDm: boolean;
  channelId?: string;
  guildId?: string;
  memoryContext: DiscordMemoryContext;
  fileName: string;
} {
  if (targetId.startsWith("dm:")) {
    const channelId = targetId.slice(3);
    return {
      isDm: true,
      channelId,
      memoryContext: { channelId, label },
      fileName: `dm-${sanitizeId(channelId)}.json`,
    };
  }
  return {
    isDm: false,
    guildId: targetId,
    memoryContext: { guildId: targetId, label },
    fileName: `server-${sanitizeId(targetId)}.json`,
  };
}

function getServerStorePath(targetId: string): string {
  ensureReportsDir();
  return path.join(REPORTS_DIR, parseReportTarget(targetId).fileName);
}

export function getReportCacheKey(context: DiscordMemoryContext): string {
  if (context.guildId) {
    return `server-${sanitizeId(context.guildId)}`;
  }
  if (context.channelId) {
    return `dm-${sanitizeId(context.channelId)}`;
  }
  return "";
}

export function getReportMarkdownPath(targetId: string): string {
  ensureReportsDir();
  const parsed = parseReportTarget(targetId);
  const mdName = parsed.fileName.replace(/\.json$/i, ".md");
  return path.join(REPORTS_DIR, mdName);
}

export function buildReportMarkdown(store: ServerSocialIntelligenceStore): string {
  const activeMembers = Object.values(store.members || {}).filter((m) => !m.optedOut);
  const hasMeaningfulOverview =
    (store.groupOverview?.totalMessagesAnalyzed ?? 0) > 0 &&
    Boolean(store.groupOverview?.summary) &&
    store.groupOverview.summary !== "No reports generated for this server yet.";
  const latestReport = store.reports?.[0];

  if (!hasMeaningfulOverview && activeMembers.length === 0 && !latestReport) {
    return "";
  }

  const isDm = store.guildId.startsWith("dm:");
  const lines: string[] = [
    `# Doodle Social & Behavioural Report (${isDm ? "DM" : "Server"}: ${store.guildName || store.guildId})`,
    `_Updated: ${store.updatedAt}_`,
    "",
  ];

  const overview = store.groupOverview;
  const vibeLines: string[] = [];
  if (overview?.summary && overview.summary !== "No reports generated for this server yet.") {
    vibeLines.push(`- Summary: ${overview.summary}`);
  }
  if (overview?.groupDynamicsSummary) {
    vibeLines.push(`- Group Dynamics: ${overview.groupDynamicsSummary}`);
  }
  if (overview?.dominantTopics?.length) {
    vibeLines.push(
      `- Dominant Topics: ${overview.dominantTopics
        .slice(0, 5)
        .map((t) => `${t.topic} (${t.sentiment})`)
        .join(", ")}`,
    );
  }
  if (overview?.collaborationPatterns?.length) {
    vibeLines.push(
      `- Collaboration Patterns: ${overview.collaborationPatterns.slice(0, 3).join("; ")}`,
    );
  }
  if (vibeLines.length > 0) {
    lines.push("## Group & Conversation Vibe", ...vibeLines, "");
  }

  if (latestReport?.conversationIntelligence) {
    const ci = latestReport.conversationIntelligence;
    const contextLines: string[] = [];
    if (ci.ongoingDiscussions?.length) {
      contextLines.push(`- Ongoing Discussions: ${ci.ongoingDiscussions.slice(0, 5).join("; ")}`);
    }
    if (ci.insideJokesAndReferences?.length) {
      contextLines.push(
        `- Inside Jokes & References: ${ci.insideJokesAndReferences.slice(0, 5).join("; ")}`,
      );
    }
    if (ci.repeatedQuestions?.length) {
      contextLines.push(`- Repeated Questions: ${ci.repeatedQuestions.slice(0, 3).join("; ")}`);
    }
    const misunderstandings = ci.misunderstandings?.length
      ? ci.misunderstandings
      : overview?.recurringMisunderstandings || [];
    if (misunderstandings.length) {
      contextLines.push(`- Watch Out / Misunderstandings: ${misunderstandings.slice(0, 3).join("; ")}`);
    }
    if (contextLines.length > 0) {
      lines.push("## Current Context & Inside Jokes", ...contextLines, "");
    }
  }

  if (activeMembers.length > 0) {
    const topMembers = [...activeMembers]
      .sort((a, b) => (b.messageCount || 0) - (a.messageCount || 0))
      .slice(0, 12);

    lines.push("## Member Behaviour & Personalisation");
    for (const m of topMembers) {
      const display = m.displayName || m.username || m.userId;
      const handle = m.username && m.username !== display ? ` (@${m.username})` : "";
      lines.push(`### ${display}${handle}`);

      const metaParts: string[] = [];
      if (m.socialRoles?.length) metaParts.push(`Roles: ${m.socialRoles.slice(0, 3).join(", ")}`);
      if (m.communicationStyles?.length) {
        metaParts.push(`Style: ${m.communicationStyles.slice(0, 4).join(", ")}`);
      }
      if (metaParts.length > 0) lines.push(`- ${metaParts.join(" | ")}`);

      const psych = m.psychologicalIndicators;
      if (psych) {
        const psychParts = [
          psych.communicationPreferences ? `Prefs: ${psych.communicationPreferences}` : "",
          psych.humourAndSarcasm ? `Humor: ${psych.humourAndSarcasm}` : "",
          psych.conflictResolution ? `Conflict: ${psych.conflictResolution}` : "",
        ].filter(Boolean);
        if (psychParts.length > 0) {
          lines.push(`- Behaviour: ${psychParts.join(" | ")}`);
        }
      }

      if (m.frequentlyDiscussedTopics?.length) {
        lines.push(`- Topics: ${m.frequentlyDiscussedTopics.slice(0, 4).join(", ")}`);
      }
      if (m.interactionPartners?.length) {
        lines.push(
          `- Dynamics: ${m.interactionPartners
            .slice(0, 3)
            .map((p) => `${p.targetName} (${p.dynamic})`)
            .join("; ")}`,
        );
      }
      if (m.recentContext) {
        lines.push(`- Recent: ${m.recentContext}`);
      }
      lines.push("");
    }
  }

  const result = lines.join("\n").trim();
  return result.length > 6000 ? `${result.slice(0, 5950)}\n...(truncated)` : result;
}

function writeReportMarkdownFile(store: ServerSocialIntelligenceStore): void {
  const md = buildReportMarkdown(store);
  if (!md) return;
  const mdPath = getReportMarkdownPath(store.guildId);
  fs.writeFileSync(mdPath, `${md}\n`, "utf8");
}

export function loadAllReportMarkdowns(): Map<string, string> {
  ensureReportsDir();
  const map = new Map<string, string>();
  let files: string[] = [];
  try {
    files = fs.readdirSync(REPORTS_DIR);
  } catch {
    return map;
  }

  // Ensure any existing .json report stores have a corresponding .md file
  for (const file of files) {
    if (!file.endsWith(".json") || file === "config.json") continue;
    if (!file.startsWith("server-") && !file.startsWith("dm-")) continue;
    const stem = file.replace(/\.json$/i, "");
    const mdPath = path.join(REPORTS_DIR, `${stem}.md`);
    if (!fs.existsSync(mdPath)) {
      try {
        const raw = fs.readFileSync(path.join(REPORTS_DIR, file), "utf8");
        const parsed = JSON.parse(raw) as Partial<ServerSocialIntelligenceStore>;
        if (parsed && typeof parsed === "object" && parsed.guildId) {
          const store = readServerIntelligenceStore(parsed.guildId, parsed.guildName);
          writeReportMarkdownFile(store);
        }
      } catch {
        // Ignore malformed JSON files
      }
    }
  }

  try {
    const mdFiles = fs
      .readdirSync(REPORTS_DIR)
      .filter((f) => f.endsWith(".md") && (f.startsWith("server-") || f.startsWith("dm-")));
    for (const file of mdFiles) {
      try {
        const content = fs.readFileSync(path.join(REPORTS_DIR, file), "utf8").trim();
        if (content) {
          map.set(file.replace(/\.md$/i, ""), content);
        }
      } catch {
        // Ignore unreadable markdown file
      }
    }
  } catch {
    // Ignore
  }

  return map;
}

export function readAllReportConfigs(): Record<string, ServerReportConfig> {
  ensureReportsDir();
  if (!fs.existsSync(CONFIG_PATH)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw) as Record<string, ServerReportConfig>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeAllReportConfigs(
  configs: Record<string, ServerReportConfig>,
): void {
  ensureReportsDir();
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(configs, null, 2), "utf8");
}

export function getOrCreateServerConfig(
  guildId: string,
  guildName?: string,
): ServerReportConfig {
  const configs = readAllReportConfigs();
  const existing = configs[guildId];
  if (existing) {
    if (guildName && guildName !== existing.guildName) {
      existing.guildName = guildName;
      configs[guildId] = existing;
      writeAllReportConfigs(configs);
    }
    return existing;
  }

  const created: ServerReportConfig = {
    guildId,
    guildName: guildName || guildId,
    enabled: false,
    intervalMinutes: 60,
    model: getDiscordBotModel(),
    nextRunAt: null,
    lastRunAt: null,
    lastStatus: "idle",
    lastError: null,
    channelCursors: {},
    channelNames: {},
    totalMessagesScanned: 0,
    totalReportsGenerated: 0,
  };
  configs[guildId] = created;
  writeAllReportConfigs(configs);
  return created;
}

export function saveServerReportConfig(params: {
  guildId: string;
  guildName?: string;
  enabled?: boolean;
  intervalMinutes?: number;
  model?: string;
}): ServerReportConfig {
  const configs = readAllReportConfigs();
  const current = getOrCreateServerConfig(params.guildId, params.guildName);

  const nextInterval =
    typeof params.intervalMinutes === "number" &&
    Number.isFinite(params.intervalMinutes)
      ? Math.max(1, Math.min(10080, Math.round(params.intervalMinutes)))
      : current.intervalMinutes;

  const nextEnabled =
    typeof params.enabled === "boolean" ? params.enabled : current.enabled;

  const intervalChanged = nextInterval !== current.intervalMinutes;
  const newlyEnabled = nextEnabled && !current.enabled;

  let nextRunAt = current.nextRunAt;
  if (!nextEnabled) {
    nextRunAt = null;
  } else if (newlyEnabled || intervalChanged || !nextRunAt) {
    nextRunAt = new Date(Date.now() + nextInterval * 60_000).toISOString();
  }

  const updated: ServerReportConfig = {
    ...current,
    guildName: params.guildName || current.guildName,
    enabled: nextEnabled,
    intervalMinutes: nextInterval,
    model: params.model?.trim() || current.model || getDiscordBotModel(),
    nextRunAt,
  };

  configs[params.guildId] = updated;
  writeAllReportConfigs(configs);
  return updated;
}

export function readServerIntelligenceStore(
  guildId: string,
  guildName?: string,
): ServerSocialIntelligenceStore {
  const filePath = getServerStorePath(guildId);
  const fallback: ServerSocialIntelligenceStore = {
    guildId,
    guildName: guildName || guildId,
    updatedAt: new Date().toISOString(),
    groupOverview: {
      summary: "No reports generated for this server yet.",
      totalMessagesAnalyzed: 0,
      activeMembersCount: 0,
      participationTrend: "stable",
      dominantTopics: [],
      subcommunities: [],
      groupDynamicsSummary: "",
      recurringMisunderstandings: [],
      collaborationPatterns: [],
    },
    members: {},
    relationshipEdges: [],
    timeline: [],
    researchLog: [],
    reports: [],
  };

  if (!fs.existsSync(filePath)) {
    return fallback;
  }

  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<ServerSocialIntelligenceStore>;
    return {
      ...fallback,
      ...parsed,
      guildId,
      guildName: guildName || parsed.guildName || guildId,
      groupOverview: {
        ...fallback.groupOverview,
        ...(parsed.groupOverview ?? {}),
      },
      members: parsed.members && typeof parsed.members === "object" ? parsed.members : {},
      relationshipEdges: Array.isArray(parsed.relationshipEdges)
        ? parsed.relationshipEdges
        : [],
      timeline: Array.isArray(parsed.timeline) ? parsed.timeline : [],
      researchLog: Array.isArray(parsed.researchLog) ? parsed.researchLog : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    };
  } catch {
    return fallback;
  }
}

export function writeServerIntelligenceStore(
  store: ServerSocialIntelligenceStore,
): void {
  const filePath = getServerStorePath(store.guildId);
  let preservedSurvey = store.survey;
  if (!preservedSurvey && fs.existsSync(filePath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
        survey?: SurveyStore;
      };
      if (existing?.survey) {
        preservedSurvey = existing.survey;
      }
    } catch {
      // ignore
    }
  }
  const toWrite: ServerSocialIntelligenceStore = preservedSurvey
    ? { ...store, survey: preservedSurvey }
    : store;
  fs.writeFileSync(filePath, JSON.stringify(toWrite, null, 2), "utf8");
  writeReportMarkdownFile(toWrite);
}

function compareSnowflakes(a: string, b: string): number {
  try {
    const ba = BigInt(a);
    const bb = BigInt(b);
    return ba < bb ? -1 : ba > bb ? 1 : 0;
  } catch {
    return a.localeCompare(b);
  }
}

interface ScannedChannelBatch {
  channelId: string;
  channelName: string;
  messages: DiscordMessage[];
  newestMessageId: string | null;
}

const MAX_MESSAGES_PER_SCAN = 3000;

async function fetchDiscordWithRateLimit(
  token: string,
  endpoint: string,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await discordFetch(token, endpoint);
    if (res.status !== 429) return res;
    const retryAfterSec =
      typeof res.data === "object" &&
      res.data &&
      "retry_after" in res.data &&
      typeof (res.data as { retry_after?: unknown }).retry_after === "number"
        ? (res.data as { retry_after: number }).retry_after
        : 1.5;
    const delayMs = Math.min(
      10_000,
      Math.max(250, Math.ceil(retryAfterSec * 1000) + 100),
    );
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return discordFetch(token, endpoint);
}

/**
 * Passively and silently reads unscanned Discord messages across text channels
 * in the target guild without posting, reacting, or triggering typing indicators.
 * On first scan (no cursor), starts from snowflake "0" to include all history,
 * capped at MAX_MESSAGES_PER_SCAN (3000) messages per scan; any leftover messages
 * are picked up automatically on subsequent scans via the saved channel cursors.
 */
async function fetchUnscannedGuildMessages(
  targetId: string,
  cursors: Record<string, string>,
): Promise<{
  batches: ScannedChannelBatch[];
  nextCursors: Record<string, string>;
  channelNames: Record<string, string>;
  totalMessages: number;
}> {
  const token = getConfiguredDiscordToken();
  if (!token) {
    throw new Error(
      "Discord Bot Token is not configured or Discord MCP is disabled.",
    );
  }

  const target = parseReportTarget(targetId);
  let textChannels: DiscordChannel[] = [];
  if (target.isDm && target.channelId) {
    textChannels = [{ id: target.channelId, name: "Direct Message", type: 1 }];
  } else {
    const channelsRes = await fetchDiscordWithRateLimit(
      token,
      `/guilds/${targetId}/channels`,
    );
    if (!channelsRes.ok || !Array.isArray(channelsRes.data)) {
      throw new Error(
        `Failed to list channels for server ${targetId} (HTTP ${channelsRes.status}).`,
      );
    }

    textChannels = (channelsRes.data as DiscordChannel[])
      .filter((c) => c.type === 0 || c.type === 5)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .slice(0, 25);
  }

  const batches: ScannedChannelBatch[] = [];
  const nextCursors: Record<string, string> = { ...cursors };
  const channelNames: Record<string, string> = {};
  let totalMessages = 0;

  for (const ch of textChannels) {
    if (totalMessages >= MAX_MESSAGES_PER_SCAN) break;

    const channelName = ch.name || ch.id;
    channelNames[ch.id] = channelName;
    const prevCursor = cursors[ch.id];
    const collected: DiscordMessage[] = [];
    let after = prevCursor || "0";

    while (totalMessages + collected.length < MAX_MESSAGES_PER_SCAN) {
      const remaining = MAX_MESSAGES_PER_SCAN - (totalMessages + collected.length);
      const pageLimit = Math.min(100, remaining);
      const res = await fetchDiscordWithRateLimit(
        token,
        `/channels/${ch.id}/messages?after=${encodeURIComponent(after)}&limit=${pageLimit}`,
      );
      if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
        break;
      }

      const rawMsgs = res.data as DiscordMessage[];
      let pageMax = after;
      for (const m of rawMsgs) {
        if (m?.id && compareSnowflakes(m.id, pageMax) > 0) {
          pageMax = m.id;
        }
      }

      const msgs = rawMsgs.filter(
        (m) => m && m.id && (m.content?.trim() || m.referenced_message),
      );
      if (msgs.length > 0) {
        msgs.sort((a, b) => compareSnowflakes(a.id, b.id));
        collected.push(...msgs);
      }

      if (compareSnowflakes(pageMax, after) <= 0) {
        break;
      }
      after = pageMax;

      if (rawMsgs.length < pageLimit) {
        break;
      }
    }

    if (
      (!prevCursor && compareSnowflakes(after, "0") > 0) ||
      (prevCursor && compareSnowflakes(after, prevCursor) > 0)
    ) {
      nextCursors[ch.id] = after;
    }

    if (collected.length > 0) {
      const newestId = collected[collected.length - 1]!.id;
      totalMessages += collected.length;
      batches.push({
        channelId: ch.id,
        channelName,
        messages: collected,
        newestMessageId: newestId,
      });
    }
  }

  return { batches, nextCursors, channelNames, totalMessages };
}

function buildSurveySummaryForPrompt(
  targetId: string,
  targetLabel: string,
): string {
  const target = parseReportTarget(targetId, targetLabel);
  const survey = readSurveyStore(target.memoryContext);
  const users = Object.values(survey.users);
  if (!survey.detectedVibe && users.length === 0 && survey.recentQuestions.length === 0) {
    return "(No survey data recorded for this server yet.)";
  }
  const lines: string[] = [];
  if (survey.detectedVibe) {
    lines.push(`Detected Server Vibe: ${survey.detectedVibe}`);
  }
  if (users.length > 0) {
    lines.push("Survey Member Profiles:");
    for (const u of users) {
      lines.push(
        `- ${u.displayName || u.username} (id: ${u.userId}, tone: ${u.languageTone || "unknown"}, votes: ${u.totalVotes}): traits=[${u.personalityTraits.join(", ")}], psychology=[${u.psychologyInsights.join("; ")}], dynamics=[${u.socialDynamics.join("; ")}], habits=[${u.habitsAndPreferences.join("; ")}]`,
      );
    }
  }
  if (survey.recentQuestions.length > 0) {
    lines.push(
      `Recent Survey Questions: ${survey.recentQuestions.slice(-5).join(" | ")}`,
    );
  }
  return lines.join("\n");
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("AI response did not contain a valid JSON object.");
  }
  const slice = candidate.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(slice);
  } catch {
    // Attempt lightweight repair for common LLM JSON quirks (trailing commas, raw control chars)
    const repaired = slice
      .replace(/,\s*([\]}])/g, "$1")
      .replace(/[\u0000-\u001F]+/g, " ");
    return JSON.parse(repaired);
  }
}

const REPORT_SYSTEM_PROMPT = `You are Doodle's Social Intelligence AI — an advanced, silent, evidence-based Social Researcher, Conversation Analyst, Behavioural Pattern Recognition Engine, Group Dynamics Researcher, and Contextual Memory System.

CRITICAL RULES:
1. You are observing passively and silently. Never suggest sending messages or alerting members.
2. Evidence-based reasoning only: clearly distinguish direct OBSERVATIONS from POSSIBLE INTERPRETATIONS.
3. Never make clinical or mental-health diagnoses, and never claim certainty about hidden intentions or inner thoughts.
4. Distinguish consistent long-term patterns from temporary/situational behaviour.
5. Recognize when evidence is insufficient; include limitations and alternative explanations.
6. Understand conversational context (Hinglish, English, slang, inside jokes, sarcasm, reply chains) rather than isolated messages.
7. Compare new observations against historical memory, survey insights, and prior member profiles/hypotheses; revise or flag contradictions when new evidence appears.

Return ONLY a single valid JSON object (no markdown fences, no commentary outside JSON) with this exact schema:
{
  "executiveSummary": "2-4 sentence synthesis of what happened in this scan window and key behavioural/group findings.",
  "groupOverview": {
    "summary": "Updated overall social portrait of the server.",
    "participationTrend": "increasing | stable | decreasing | fluctuating",
    "dominantTopics": [
      { "topic": "string", "frequency": 1, "sentiment": "positive | neutral | playful | tense | mixed", "trend": "rising | steady | fading" }
    ],
    "subcommunities": [
      { "name": "string", "members": ["DisplayName"], "sharedInterests": ["string"] }
    ],
    "groupDynamicsSummary": "How the group interacts, collaborates, or debates.",
    "recurringMisunderstandings": ["string"],
    "collaborationPatterns": ["string"]
  },
  "insights": [
    {
      "title": "Short descriptive title",
      "category": "human_behaviour | psychological_pattern | group_dynamics | conversation_intelligence",
      "targetMember": "Member display name or Group",
      "observation": "OBSERVATION: What was directly observed in the conversations?",
      "pattern": "PATTERN: What recurring behaviour or communication pattern was identified?",
      "evidence": ["Direct short quote or paraphrased message reference with channel & author"],
      "possibleInterpretation": "POSSIBLE INTERPRETATION: Plausible non-clinical explanations.",
      "confidence": "High | Medium | Low",
      "alternativeExplanations": ["What else could explain the observed behaviour?"],
      "historicalComparison": "HISTORICAL COMPARISON: How does this compare to memory/survey/previous reports?",
      "limitations": "What data is missing or ambiguous?"
    }
  ],
  "memberUpdates": [
    {
      "userId": "Discord userId if known, else normalized username",
      "username": "username",
      "displayName": "displayName",
      "messageCountDelta": 0,
      "communicationStyles": ["analytical | expressive | humorous | reserved | diplomatic | direct"],
      "socialRoles": ["discussion initiator | mediator | collaborator | frequent contributor | humorist | observer"],
      "psychologicalIndicators": {
        "communicationConfidence": "observable indicator",
        "emotionalExpression": "observable indicator",
        "empathyAndAcknowledgement": "observable indicator",
        "conflictResolution": "observable indicator",
        "decisionMaking": "observable indicator",
        "cooperation": "observable indicator",
        "humourAndSarcasm": "observable indicator",
        "discussionParticipation": "observable indicator",
        "disagreementResponse": "observable indicator",
        "conversationalConsistency": "observable indicator",
        "communicationPreferences": "observable indicator"
      },
      "frequentlyDiscussedTopics": ["string"],
      "interactionPartners": [
        { "targetId": "userId or username", "targetName": "DisplayName", "strength": 1, "dynamic": "e.g. playful banter, technical collaboration" }
      ],
      "participationTrend": "increasing | stable | decreasing | sporadic",
      "consistentPatterns": ["string"],
      "temporaryBehaviors": ["string"],
      "recentContext": "1-2 sentence summary of their recent activity"
    }
  ],
  "relationshipEdges": [
    {
      "sourceId": "userId or username",
      "sourceName": "DisplayName",
      "targetId": "userId or username",
      "targetName": "DisplayName",
      "weight": 1,
      "dynamic": "string",
      "topics": ["string"]
    }
  ],
  "conversationIntelligence": {
    "ongoingDiscussions": ["string"],
    "insideJokesAndReferences": ["string"],
    "repeatedQuestions": ["string"],
    "misunderstandings": ["string"]
  },
  "timelineEntry": {
    "periodLabel": "e.g. 2026-12-21 21:30 or Session Scan",
    "title": "Short milestone title",
    "summary": "Chronological behavioural observation for this period",
    "detectedChanges": ["Meaningful shifts compared to prior baseline"],
    "evidence": ["Supporting message/memory evidence"],
    "confidence": "High | Medium | Low"
  },
  "researchLogEntries": [
    {
      "type": "hypothesis | discovery | revision | contradiction",
      "statement": "Clear research statement or hypothesis",
      "status": "supported | evaluating | revised | insufficient_evidence",
      "confidence": "High | Medium | Low",
      "evidence": ["string"],
      "limitations": "string"
    }
  ],
  "memoryUpdates": [
    {
      "section": "People & Roles | Context & Topics | Decisions & Facts",
      "entry": "Concise 1-sentence durable fact from messages or survey that is NOT already present in SERVER/DM MEMORY (.md)"
    }
  ],
  "limitations": "Overall limitations of this scan window (e.g. sample size, missing voice context, etc.)"
}`;

function syncReportMemoriesToMemoryMd(
  context: DiscordMemoryContext,
  rawUpdates: unknown,
  existingMemoryMd: string,
): number {
  if (!Array.isArray(rawUpdates) || rawUpdates.length === 0) return 0;
  const existingLower = existingMemoryMd.toLowerCase();
  const allowedSections = new Set([
    "People & Roles",
    "Context & Topics",
    "Decisions & Facts",
  ]);
  let added = 0;

  for (const item of rawUpdates as Array<Record<string, unknown>>) {
    const rawSection = String(item?.section || "Decisions & Facts").trim();
    const section = allowedSections.has(rawSection)
      ? rawSection
      : "Decisions & Facts";
    const entry = String(item?.entry || "")
      .trim()
      .replace(/\s+/g, " ");
    if (!entry || entry.length < 8) continue;

    // Skip if this fact is already substantially present in memory.md
    if (existingLower.includes(entry.toLowerCase())) continue;

    const res = appendDiscordMemory(context, section, entry);
    if (res.ok && !res.deduplicated) {
      added += 1;
    }
  }
  return added;
}

export async function runServerReport(
  guildId: string,
  options?: { force?: boolean },
): Promise<{
  ok: boolean;
  skipped?: boolean;
  message?: string;
  config: ServerReportConfig;
  store: ServerSocialIntelligenceStore;
}> {
  const running = getRunningGuilds();
  if (running.has(guildId)) {
    const config = getOrCreateServerConfig(guildId);
    const store = readServerIntelligenceStore(guildId, config.guildName);
    return {
      ok: false,
      message: "A report scan is already running for this server.",
      config,
      store,
    };
  }

  running.add(guildId);
  const configs = readAllReportConfigs();
  const target = parseReportTarget(guildId);
  const botGuild = !target.isDm
    ? getDiscordBotState().guilds.find((x) => x.id === guildId)
    : undefined;
  const config = getOrCreateServerConfig(guildId, botGuild?.name);
  const guildName = botGuild?.name || config.guildName || guildId;
  const memoryContext = parseReportTarget(guildId, guildName).memoryContext;

  config.lastStatus = "running";
  config.lastError = null;
  configs[guildId] = config;
  writeAllReportConfigs(configs);

  try {
    const store = readServerIntelligenceStore(guildId, guildName);
    const scan = await fetchUnscannedGuildMessages(
      guildId,
      config.channelCursors ?? {},
    );

    // Filter out opted-out members
    const filteredBatches = scan.batches.map((b) => ({
      ...b,
      messages: b.messages.filter((m) => !store.members[m.author.id]?.optedOut),
    }));
    const scannableCount = filteredBatches.reduce(
      (acc, b) => acc + b.messages.length,
      0,
    );

    if (
      scannableCount === 0 &&
      !options?.force &&
      store.reports.length > 0
    ) {
      const nowIso = new Date().toISOString();
      const nextRunAt = config.enabled
        ? new Date(Date.now() + config.intervalMinutes * 60_000).toISOString()
        : null;
      const updatedConfig: ServerReportConfig = {
        ...config,
        guildName,
        channelNames: { ...config.channelNames, ...scan.channelNames },
        lastRunAt: nowIso,
        nextRunAt,
        lastStatus: "success",
        lastError: null,
      };
      const latestConfigs = readAllReportConfigs();
      latestConfigs[guildId] = updatedConfig;
      writeAllReportConfigs(latestConfigs);
      return {
        ok: true,
        skipped: true,
        message: "No new unscanned messages since the last report.",
        config: updatedConfig,
        store,
      };
    }

    const memoryMd = readDiscordMemory(memoryContext);
    const surveySummary = buildSurveySummaryForPrompt(guildId, guildName);

    const formattedMessages = filteredBatches
      .filter((b) => b.messages.length > 0)
      .map((b) => {
        const lines = b.messages.slice(-150).map((m) => {
          const name = m.author.global_name || m.author.username;
          const replyPrefix = m.referenced_message?.author
            ? `[replying to ${m.referenced_message.author.global_name || m.referenced_message.author.username}: "${(m.referenced_message.content || "").slice(0, 80)}"] `
            : "";
          const botTag = m.author.bot ? " [BOT]" : "";
          return `[${m.timestamp}] ${name}${botTag} (id:${m.author.id}): ${replyPrefix}${m.content}`;
        });
        return `### #${b.channelName} (${b.messages.length} unscanned messages)\n${lines.join("\n")}`;
      })
      .join("\n\n");

    const priorProfilesSummary = Object.values(store.members)
      .slice(0, 20)
      .map(
        (m) =>
          `- ${m.displayName} (id:${m.userId}, msgs:${m.messageCount}): styles=[${m.communicationStyles.join(", ")}], roles=[${m.socialRoles.join(", ")}], consistent=[${m.temporaryVsConsistent.consistentPatterns.join("; ")}]`,
      )
      .join("\n");

    const priorResearchSummary = store.researchLog
      .slice(0, 10)
      .map((r) => `- [${r.type}/${r.status}/${r.confidence}] ${r.statement}`)
      .join("\n");

    const userPrompt = `TARGET SERVER: ${guildName} (guildId: ${guildId})
SCAN TIMESTAMP: ${new Date().toISOString()}
NEW UNSCANNED MESSAGES COUNT: ${scannableCount}

=== SERVER MEMORY (.md) ===
${memoryMd.slice(0, 6000)}

=== SERVER SURVEY INTELLIGENCE ===
${surveySummary.slice(0, 4000)}

=== EXISTING MEMBER PROFILES ===
${priorProfilesSummary || "(None yet — this is the initial baseline.)"}

=== PRIOR RESEARCH LOG ===
${priorResearchSummary || "(None yet.)"}

=== NEW UNSCANNED DISCORD MESSAGES ===
${formattedMessages ? formattedMessages.slice(0, 24000) : "(No new Discord messages in this window — synthesize from Server Memory and Survey Data, and explicitly note the absence of new messages in limitations.)"}`;

    const aiRes = await runConfiguredAiPrompt({
      systemInstruction: REPORT_SYSTEM_PROMPT,
      userPrompt,
      modelOverride: config.model,
      responseMimeType: "application/json",
    });

    const parsed = extractJsonObject(aiRes.text) as Record<string, unknown>;
    const nowIso = new Date().toISOString();
    const reportId = `rep-${Date.now()}`;

    // Merge group overview
    const rawOverview = (parsed.groupOverview ?? {}) as Partial<GroupOverviewData>;
    const nextTotalAnalyzed =
      store.groupOverview.totalMessagesAnalyzed + scannableCount;

    // Merge members
    const nextMembers: Record<string, MemberIntelligenceProfile> = {
      ...store.members,
    };
    const memberUpdates = Array.isArray(parsed.memberUpdates)
      ? (parsed.memberUpdates as Array<Record<string, unknown>>)
      : [];

    for (const mu of memberUpdates) {
      const uid = String(mu.userId || mu.username || "").trim();
      if (!uid) continue;
      if (nextMembers[uid]?.optedOut) continue;
      const prev = nextMembers[uid];
      const delta =
        typeof mu.messageCountDelta === "number" ? mu.messageCountDelta : 0;
      const rawPsych = (mu.psychologicalIndicators ?? {}) as Partial<PsychologicalIndicators>;
      nextMembers[uid] = {
        userId: uid,
        username: String(mu.username || prev?.username || uid),
        displayName: String(
          mu.displayName || mu.username || prev?.displayName || uid,
        ),
        optedOut: prev?.optedOut ?? false,
        communicationStyles: Array.isArray(mu.communicationStyles)
          ? mu.communicationStyles.map(String)
          : prev?.communicationStyles ?? [],
        socialRoles: Array.isArray(mu.socialRoles)
          ? mu.socialRoles.map(String)
          : prev?.socialRoles ?? [],
        psychologicalIndicators: {
          communicationConfidence: String(
            rawPsych.communicationConfidence ||
              prev?.psychologicalIndicators.communicationConfidence ||
              "Insufficient evidence",
          ),
          emotionalExpression: String(
            rawPsych.emotionalExpression ||
              prev?.psychologicalIndicators.emotionalExpression ||
              "Insufficient evidence",
          ),
          empathyAndAcknowledgement: String(
            rawPsych.empathyAndAcknowledgement ||
              prev?.psychologicalIndicators.empathyAndAcknowledgement ||
              "Insufficient evidence",
          ),
          conflictResolution: String(
            rawPsych.conflictResolution ||
              prev?.psychologicalIndicators.conflictResolution ||
              "Insufficient evidence",
          ),
          decisionMaking: String(
            rawPsych.decisionMaking ||
              prev?.psychologicalIndicators.decisionMaking ||
              "Insufficient evidence",
          ),
          cooperation: String(
            rawPsych.cooperation ||
              prev?.psychologicalIndicators.cooperation ||
              "Insufficient evidence",
          ),
          humourAndSarcasm: String(
            rawPsych.humourAndSarcasm ||
              prev?.psychologicalIndicators.humourAndSarcasm ||
              "Insufficient evidence",
          ),
          discussionParticipation: String(
            rawPsych.discussionParticipation ||
              prev?.psychologicalIndicators.discussionParticipation ||
              "Insufficient evidence",
          ),
          disagreementResponse: String(
            rawPsych.disagreementResponse ||
              prev?.psychologicalIndicators.disagreementResponse ||
              "Insufficient evidence",
          ),
          conversationalConsistency: String(
            rawPsych.conversationalConsistency ||
              prev?.psychologicalIndicators.conversationalConsistency ||
              "Insufficient evidence",
          ),
          communicationPreferences: String(
            rawPsych.communicationPreferences ||
              prev?.psychologicalIndicators.communicationPreferences ||
              "Insufficient evidence",
          ),
        },
        frequentlyDiscussedTopics: Array.isArray(mu.frequentlyDiscussedTopics)
          ? mu.frequentlyDiscussedTopics.map(String)
          : prev?.frequentlyDiscussedTopics ?? [],
        interactionPartners: Array.isArray(mu.interactionPartners)
          ? (mu.interactionPartners as MemberInteractionPartner[])
          : prev?.interactionPartners ?? [],
        participationTrend: String(
          mu.participationTrend || prev?.participationTrend || "stable",
        ),
        temporaryVsConsistent: {
          consistentPatterns: Array.isArray(mu.consistentPatterns)
            ? mu.consistentPatterns.map(String)
            : prev?.temporaryVsConsistent.consistentPatterns ?? [],
          temporaryBehaviors: Array.isArray(mu.temporaryBehaviors)
            ? mu.temporaryBehaviors.map(String)
            : prev?.temporaryVsConsistent.temporaryBehaviors ?? [],
        },
        recentContext: String(mu.recentContext || prev?.recentContext || ""),
        lastUpdatedAt: nowIso,
        messageCount: (prev?.messageCount ?? 0) + Math.max(0, delta),
        userNotes: prev?.userNotes,
      };
    }

    const rawEdges = Array.isArray(parsed.relationshipEdges)
      ? (parsed.relationshipEdges as RelationshipEdge[])
      : [];
    const mergedEdges = rawEdges.length > 0 ? rawEdges : store.relationshipEdges;

    const rawInsights = Array.isArray(parsed.insights)
      ? (parsed.insights as StructuredBehaviouralInsight[])
      : [];

    const rawConv = (parsed.conversationIntelligence ?? {}) as Partial<
      SocialIntelligenceReport["conversationIntelligence"]
    >;

    const newReport: SocialIntelligenceReport = {
      id: reportId,
      createdAt: nowIso,
      guildId,
      guildName,
      modelUsed: aiRes.modelUsed,
      newMessagesCount: scannableCount,
      channelsScanned: filteredBatches.map((b) => ({
        channelId: b.channelId,
        channelName: b.channelName,
        messageCount: b.messages.length,
      })),
      executiveSummary: String(
        parsed.executiveSummary || "Periodic social intelligence scan completed.",
      ),
      insights: rawInsights,
      conversationIntelligence: {
        ongoingDiscussions: Array.isArray(rawConv.ongoingDiscussions)
          ? rawConv.ongoingDiscussions.map(String)
          : [],
        insideJokesAndReferences: Array.isArray(
          rawConv.insideJokesAndReferences,
        )
          ? rawConv.insideJokesAndReferences.map(String)
          : [],
        repeatedQuestions: Array.isArray(rawConv.repeatedQuestions)
          ? rawConv.repeatedQuestions.map(String)
          : [],
        misunderstandings: Array.isArray(rawConv.misunderstandings)
          ? rawConv.misunderstandings.map(String)
          : [],
      },
      limitations: String(
        parsed.limitations || "Observational text analysis only.",
      ),
    };

    const nextTimeline = [...store.timeline];
    if (parsed.timelineEntry && typeof parsed.timelineEntry === "object") {
      const te = parsed.timelineEntry as Record<string, unknown>;
      nextTimeline.unshift({
        id: `tl-${Date.now()}`,
        timestamp: nowIso,
        periodLabel: String(te.periodLabel || nowIso.slice(0, 16).replace("T", " ")),
        title: String(te.title || "Periodic Observation"),
        summary: String(te.summary || ""),
        detectedChanges: Array.isArray(te.detectedChanges)
          ? te.detectedChanges.map(String)
          : [],
        evidence: Array.isArray(te.evidence) ? te.evidence.map(String) : [],
        confidence:
          te.confidence === "High" || te.confidence === "Low"
            ? te.confidence
            : "Medium",
      });
    }

    const nextResearchLog = [...store.researchLog];
    if (Array.isArray(parsed.researchLogEntries)) {
      for (const rl of parsed.researchLogEntries as Array<Record<string, unknown>>) {
        nextResearchLog.unshift({
          id: `rl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          type:
            rl.type === "discovery" ||
            rl.type === "revision" ||
            rl.type === "contradiction"
              ? rl.type
              : "hypothesis",
          statement: String(rl.statement || ""),
          status:
            rl.status === "supported" ||
            rl.status === "revised" ||
            rl.status === "insufficient_evidence"
              ? rl.status
              : "evaluating",
          confidence:
            rl.confidence === "High" || rl.confidence === "Low"
              ? rl.confidence
              : "Medium",
          evidence: Array.isArray(rl.evidence) ? rl.evidence.map(String) : [],
          limitations: String(rl.limitations || ""),
        });
      }
    }

    const updatedStore: ServerSocialIntelligenceStore = {
      guildId,
      guildName,
      updatedAt: nowIso,
      groupOverview: {
        summary: String(
          rawOverview.summary || store.groupOverview.summary || "",
        ),
        totalMessagesAnalyzed: nextTotalAnalyzed,
        activeMembersCount: Object.keys(nextMembers).length,
        participationTrend: String(
          rawOverview.participationTrend ||
            store.groupOverview.participationTrend ||
            "stable",
        ),
        dominantTopics: Array.isArray(rawOverview.dominantTopics)
          ? rawOverview.dominantTopics
          : store.groupOverview.dominantTopics,
        subcommunities: Array.isArray(rawOverview.subcommunities)
          ? rawOverview.subcommunities
          : store.groupOverview.subcommunities,
        groupDynamicsSummary: String(
          rawOverview.groupDynamicsSummary ||
            store.groupOverview.groupDynamicsSummary ||
            "",
        ),
        recurringMisunderstandings: Array.isArray(
          rawOverview.recurringMisunderstandings,
        )
          ? rawOverview.recurringMisunderstandings.map(String)
          : store.groupOverview.recurringMisunderstandings,
        collaborationPatterns: Array.isArray(rawOverview.collaborationPatterns)
          ? rawOverview.collaborationPatterns.map(String)
          : store.groupOverview.collaborationPatterns,
      },
      members: nextMembers,
      relationshipEdges: mergedEdges,
      timeline: nextTimeline.slice(0, 100),
      researchLog: nextResearchLog.slice(0, 150),
      reports: [newReport, ...store.reports].slice(0, 50),
    };

    writeServerIntelligenceStore(updatedStore);
    syncReportMemoriesToMemoryMd(memoryContext, parsed.memoryUpdates, memoryMd);

    const nextRunAt = config.enabled
      ? new Date(Date.now() + config.intervalMinutes * 60_000).toISOString()
      : null;

    const latestConfigs = readAllReportConfigs();
    const updatedConfig: ServerReportConfig = {
      ...config,
      guildName,
      channelCursors: scan.nextCursors,
      channelNames: { ...config.channelNames, ...scan.channelNames },
      lastRunAt: nowIso,
      nextRunAt,
      lastStatus: "success",
      lastError: null,
      totalMessagesScanned: config.totalMessagesScanned + scannableCount,
      totalReportsGenerated: config.totalReportsGenerated + 1,
    };
    latestConfigs[guildId] = updatedConfig;
    writeAllReportConfigs(latestConfigs);

    return {
      ok: true,
      config: updatedConfig,
      store: updatedStore,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const latestConfigs = readAllReportConfigs();
    const nextRunAt = config.enabled
      ? new Date(Date.now() + config.intervalMinutes * 60_000).toISOString()
      : null;
    const erroredConfig: ServerReportConfig = {
      ...config,
      guildName,
      lastStatus: "error",
      lastError: message,
      nextRunAt,
    };
    latestConfigs[guildId] = erroredConfig;
    writeAllReportConfigs(latestConfigs);

    return {
      ok: false,
      message,
      config: erroredConfig,
      store: readServerIntelligenceStore(guildId, guildName),
    };
  } finally {
    running.delete(guildId);
  }
}

export function ensureDiscordReportSchedulerStarted() {
  if (g.__doodleReportSchedulerTimer) return;
  g.__doodleReportSchedulerTimer = setInterval(() => {
    const configs = readAllReportConfigs();
    const now = Date.now();
    for (const cfg of Object.values(configs)) {
      if (!cfg.enabled || !cfg.nextRunAt) continue;
      if (cfg.lastStatus === "running") continue;
      const dueAt = Date.parse(cfg.nextRunAt);
      if (Number.isFinite(dueAt) && dueAt <= now) {
        void runServerReport(cfg.guildId).catch(() => {});
      }
    }
  }, 15_000);
}
