import {
  ensureDiscordBotAutoStarted,
  getDiscordBotState,
} from "@/lib/discord-bot";
import { listDiscordDms, readDiscordMemory } from "@/lib/discord-memory";
import {
  getReportMarkdownPath,
  readAllReportConfigs,
  runServerReport,
} from "@/lib/discord-reports";
import {
  DEFAULT_MCP_SERVERS,
  readJsonStore,
  type McpServerEntry,
} from "@/lib/doodle-store";
import {
  listWhatsAppChats,
  readWhatsAppMessages,
  sendWhatsAppMessage,
} from "@/lib/whatsapp-client";

export const MCP_TOOL_NAMES = new Set([
  "whatsapp_list_chats",
  "whatsapp_read_messages",
  "whatsapp_send_message",
  "discord_list_guilds",
  "discord_list_channels",
  "discord_list_dms",
  "discord_read_messages",
  "discord_send_message",
  "discord_read_memory",
  "discord_generate_report",
  "notion_search",
  "notion_read_page",
  "notion_create_page",
]);

function getEnabledServers() {
  const servers = readJsonStore<McpServerEntry[]>(
    "mcp.json",
    DEFAULT_MCP_SERVERS,
  );
  return new Map(servers.filter((s) => s.enabled).map((s) => [s.id, s]));
}

export function getInteractionMcpTools() {
  const enabled = getEnabledServers();
  const tools: Array<{
    type: "function";
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }> = [];

  if (enabled.has("whatsapp")) {
    tools.push(
      {
        type: "function",
        name: "whatsapp_list_chats",
        description: "List recent WhatsApp chats with last message preview.",
        parameters: {
          type: "object",
          properties: {
            limit: { type: "number", description: "Max chats (default 20)" },
          },
        },
      },
      {
        type: "function",
        name: "whatsapp_read_messages",
        description: "Read recent messages from a specific WhatsApp chatId.",
        parameters: {
          type: "object",
          properties: {
            chatId: { type: "string", description: "WhatsApp chatId (JID)" },
            limit: { type: "number", description: "Max messages (default 20)" },
          },
          required: ["chatId"],
        },
      },
      {
        type: "function",
        name: "whatsapp_send_message",
        description: "Send a WhatsApp message to a chatId or phone number.",
        parameters: {
          type: "object",
          properties: {
            chatId: { type: "string", description: "WhatsApp chatId or phone number" },
            text: { type: "string", description: "Message text" },
          },
          required: ["chatId", "text"],
        },
      },
    );
  }

  if (enabled.has("discord")) {
    ensureDiscordBotAutoStarted();
    tools.push(
      {
        type: "function",
        name: "discord_list_guilds",
        description: "List Discord servers (guilds) the bot belongs to.",
        parameters: { type: "object", properties: {} },
      },
      {
        type: "function",
        name: "discord_list_channels",
        description: "List text channels in a Discord server (guild).",
        parameters: {
          type: "object",
          properties: {
            guildId: { type: "string", description: "Discord guild ID" },
          },
          required: ["guildId"],
        },
      },
      {
        type: "function",
        name: "discord_list_dms",
        description:
          "List Discord DM conversations the bot has participated in.",
        parameters: { type: "object", properties: {} },
      },
      {
        type: "function",
        name: "discord_read_memory",
        description:
          "Read the Discord bot's persistent Markdown memory file. Do NOT use this when the user asks for a report, summary, summarise, or scan—use discord_generate_report instead.",
        parameters: { type: "object", properties: {} },
      },
      {
        type: "function",
        name: "discord_read_messages",
        description:
          "Read raw recent messages from a single Discord channel. Do NOT use this when the user asks for a report, summary, summarise, or scan—use discord_generate_report instead.",
        parameters: {
          type: "object",
          properties: {
            channelId: { type: "string", description: "Discord channel ID" },
            limit: { type: "number", description: "Number of messages (1-50)" },
          },
          required: ["channelId"],
        },
      },
      {
        type: "function",
        name: "discord_send_message",
        description: "Send a message to a Discord channel.",
        parameters: {
          type: "object",
          properties: {
            channelId: { type: "string", description: "Discord channel ID" },
            content: { type: "string", description: "Message text" },
          },
          required: ["channelId", "content"],
        },
      },
      {
        type: "function",
        name: "discord_generate_report",
        description:
          "Scan the latest Discord messages for a server (or DM), generate an actual intelligence report, update the server's memory .md and report .md files, and return the report summary. Use whenever the user asks to generate a report, start a scan, gimme report, gimme summary, or summarise/summarize a server. If no server name was provided, omit serverName/guildId to receive available servers and ask the user.",
        parameters: {
          type: "object",
          properties: {
            serverName: {
              type: "string",
              description:
                "Name or ID of the Discord server (or DM) to scan and generate a report for. Omit if the user did not specify one yet.",
            },
            guildId: {
              type: "string",
              description:
                "Exact Discord guild ID (or dm:<channelId>) if already known.",
            },
          },
        },
      },
    );
  }

  if (enabled.has("notion")) {
    tools.push(
      {
        type: "function",
        name: "notion_search",
        description: "Search Notion pages and databases by title/query.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query" },
          },
        },
      },
      {
        type: "function",
        name: "notion_read_page",
        description: "Read blocks/content of a Notion page by pageId.",
        parameters: {
          type: "object",
          properties: {
            pageId: { type: "string", description: "Notion page ID" },
          },
          required: ["pageId"],
        },
      },
      {
        type: "function",
        name: "notion_create_page",
        description: "Create a new Notion page under a parent page ID.",
        parameters: {
          type: "object",
          properties: {
            parentPageId: { type: "string", description: "Parent Notion page ID" },
            title: { type: "string", description: "Page title" },
            content: { type: "string", description: "Paragraph text content" },
          },
          required: ["parentPageId", "title"],
        },
      },
    );
  }

  return tools;
}

export function getMcpSystemPrompt(): string {
  const mcpTools = getInteractionMcpTools();
  if (mcpTools.length === 0) return "";
  return `MCP TOOLS ACTIVE: You have direct API tools connected: ${mcpTools.map((t) => t.name).join(", ")}.
When the user asks about Discord, Notion, or WhatsApp (e.g. reading/sending messages or checking channels), ALWAYS call these MCP tools directly—NEVER open the desktop app or ask to look at the screen.
CRITICAL DISCORD REPORT RULE ("summarise" / "summary" / "report" / "scan" = \`discord_generate_report\`):
- Whenever the user asks for a report, summary, summarise, summarize, or scan (including casual/Hinglish like "report de", "summary de", "gimme report", "gimme summary", "start scan", "summarise <server>"), you MUST call \`discord_generate_report\`.
- NEVER use \`discord_read_messages\`, \`discord_list_channels\`, or \`discord_read_memory\` to manually summarize a server when the user asks for a report/summary/scan—ONLY \`discord_generate_report\` runs the actual scan, saves to Report History in the Reports section, and updates memory.md and report.md.
- If the user did NOT provide a server name, call \`discord_generate_report\` with no arguments to get \`availableServers\`, and ask the user which server they want to scan.
- Once the server name is provided, call \`discord_generate_report\` with \`serverName\`. Then give the user a short, clear summary of the generated report, end with a concise **Conclusion**, and confirm that Report History, report .md, and server memory .md were updated.`;
}

interface ReportTargetCandidate {
  id: string;
  name: string;
}

async function listReportTargetCandidates(
  headers: Record<string, string>,
): Promise<ReportTargetCandidate[]> {
  const map = new Map<string, ReportTargetCandidate>();

  for (const g of getDiscordBotState().guilds) {
    map.set(g.id, { id: g.id, name: g.name });
  }

  if (map.size === 0) {
    try {
      const res = await fetch("https://discord.com/api/v10/users/@me/guilds", {
        headers,
      });
      if (res.ok) {
        const guilds = (await res.json()) as Array<{
          id?: string;
          name?: string;
        }>;
        for (const g of guilds) {
          if (g.id) {
            map.set(g.id, { id: g.id, name: g.name || g.id });
          }
        }
      }
    } catch {
      // Ignore network fallback failure; rely on local stores
    }
  }

  for (const dm of listDiscordDms()) {
    const dmId = `dm:${dm.channelId}`;
    if (!map.has(dmId)) {
      map.set(dmId, {
        id: dmId,
        name: `DM · ${dm.username || dm.userId}`,
      });
    }
  }

  for (const cfg of Object.values(readAllReportConfigs())) {
    if (!map.has(cfg.guildId)) {
      map.set(cfg.guildId, {
        id: cfg.guildId,
        name: cfg.guildName || cfg.guildId,
      });
    }
  }

  return Array.from(map.values());
}

function resolveReportTarget(
  query: string,
  candidates: ReportTargetCandidate[],
): {
  match?: ReportTargetCandidate;
  ambiguous?: ReportTargetCandidate[];
} {
  const q = query.trim().toLowerCase();
  if (!q) return {};

  const exactId = candidates.find((c) => c.id.toLowerCase() === q);
  if (exactId) return { match: exactId };

  const exactName = candidates.find((c) => c.name.trim().toLowerCase() === q);
  if (exactName) return { match: exactName };

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/^dm\s*[·:-]\s*/i, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  const normQ = normalize(q);
  if (normQ) {
    const exactNorm = candidates.find((c) => normalize(c.name) === normQ);
    if (exactNorm) return { match: exactNorm };

    // Prefer whole-word / token match (e.g. "discord server study" -> "study")
    const qTokens = new Set(normQ.split(/\s+/).filter(Boolean));
    const tokenMatches = candidates.filter((c) => {
      const cNorm = normalize(c.name);
      if (!cNorm) return false;
      const cTokens = cNorm.split(/\s+/).filter(Boolean);
      return (
        cTokens.every((t) => qTokens.has(t)) ||
        normQ.split(/\s+/).every((t) => cTokens.includes(t))
      );
    });
    if (tokenMatches.length === 1) return { match: tokenMatches[0] };
    if (tokenMatches.length > 1) return { ambiguous: tokenMatches };

    const partial = candidates.filter((c) => {
      const n = normalize(c.name);
      return n.length >= 3 && (n.includes(normQ) || normQ.includes(n));
    });
    if (partial.length === 1) return { match: partial[0] };
    if (partial.length > 1) return { ambiguous: partial };
  }

  return {};
}

export async function executeMcpToolCall(
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const enabled = getEnabledServers();

  // WhatsApp
  if (name === "whatsapp_list_chats") {
    return { ok: true, chats: listWhatsAppChats(Number(args.limit) || 20) };
  }
  if (name === "whatsapp_read_messages") {
    return {
      ok: true,
      messages: readWhatsAppMessages(
        String(args.chatId ?? ""),
        Number(args.limit) || 20,
      ),
    };
  }
  if (name === "whatsapp_send_message") {
    return await sendWhatsAppMessage(
      String(args.chatId ?? ""),
      String(args.text ?? ""),
    );
  }

  // Discord
  if (name.startsWith("discord_")) {
    const token = enabled.get("discord")?.env?.DISCORD_TOKEN?.trim();
    if (!token) {
      return { ok: false, error: "Discord Bot Token is not configured in MCP." };
    }
    const headers = {
      Authorization: `Bot ${token}`,
      "Content-Type": "application/json",
    };

    if (name === "discord_list_guilds") {
      const res = await fetch("https://discord.com/api/v10/users/@me/guilds", {
        headers,
      });
      const data = await res.json();
      return res.ok ? { ok: true, guilds: data } : { ok: false, error: data };
    }
    if (name === "discord_list_channels") {
      const guildId = String(args.guildId ?? "");
      const res = await fetch(
        `https://discord.com/api/v10/guilds/${guildId}/channels`,
        { headers },
      );
      const data = await res.json();
      return res.ok ? { ok: true, channels: data } : { ok: false, error: data };
    }
    if (name === "discord_list_dms") {
      return { ok: true, dms: listDiscordDms() };
    }
    if (name === "discord_read_memory") {
      return { ok: true, memory: readDiscordMemory() };
    }
    if (name === "discord_read_messages") {
      const channelId = String(args.channelId ?? "");
      const limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
      const res = await fetch(
        `https://discord.com/api/v10/channels/${channelId}/messages?limit=${limit}`,
        { headers },
      );
      const data = await res.json();
      return res.ok ? { ok: true, messages: data } : { ok: false, error: data };
    }
    if (name === "discord_send_message") {
      const channelId = String(args.channelId ?? "");
      const res = await fetch(
        `https://discord.com/api/v10/channels/${channelId}/messages`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ content: String(args.content ?? "") }),
        },
      );
      const data = await res.json();
      return res.ok ? { ok: true, message: data } : { ok: false, error: data };
    }
    if (name === "discord_generate_report") {
      const candidates = await listReportTargetCandidates(headers);
      const rawQuery = String(args.guildId ?? args.serverName ?? "").trim();

      if (!rawQuery) {
        return {
          ok: false,
          needsServerName: true,
          availableServers: candidates,
          message:
            "No server name was provided. Ask the user which Discord server (or DM) they want to scan and generate a report for.",
        };
      }

      const resolution = resolveReportTarget(rawQuery, candidates);
      if (resolution.ambiguous) {
        return {
          ok: false,
          needsClarification: true,
          query: rawQuery,
          matches: resolution.ambiguous,
          message:
            "Multiple servers match that name. Ask the user to clarify which server they want to scan.",
        };
      }

      if (!resolution.match) {
        return {
          ok: false,
          notFound: true,
          query: rawQuery,
          availableServers: candidates,
          message: `No Discord server matching "${rawQuery}" was found. Ask the user to pick from availableServers.`,
        };
      }

      const target = resolution.match;
      const result = await runServerReport(target.id, { force: true });
      if (!result.ok) {
        return {
          ok: false,
          guildId: target.id,
          guildName: target.name,
          error:
            result.message ||
            result.config.lastError ||
            "Failed to generate report.",
        };
      }

      const latestReport = result.store.reports[0] ?? null;
      return {
        ok: true,
        guildId: target.id,
        guildName: result.config.guildName || target.name,
        reportId: latestReport?.id ?? null,
        createdAt: latestReport?.createdAt ?? null,
        newMessagesScanned: latestReport?.newMessagesCount ?? 0,
        channelsScanned: latestReport?.channelsScanned ?? [],
        executiveSummary: latestReport?.executiveSummary ?? "",
        keyInsights: (latestReport?.insights ?? []).slice(0, 5).map((ins) => ({
          title: ins.title,
          category: ins.category,
          targetMember: ins.targetMember,
          observation: ins.observation,
          pattern: ins.pattern,
          confidence: ins.confidence,
        })),
        ongoingDiscussions:
          latestReport?.conversationIntelligence?.ongoingDiscussions ?? [],
        limitations: latestReport?.limitations ?? "",
        reportMarkdownPath: getReportMarkdownPath(target.id),
        memoryUpdated: true,
        reportMarkdownUpdated: true,
      };
    }
  }

  // Notion
  if (name.startsWith("notion_")) {
    const token = enabled.get("notion")?.env?.NOTION_API_KEY?.trim();
    if (!token) {
      return {
        ok: false,
        error: "Notion Integration Token is not configured in MCP.",
      };
    }
    const headers = {
      Authorization: `Bearer ${token}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    };

    if (name === "notion_search") {
      const res = await fetch("https://api.notion.com/v1/search", {
        method: "POST",
        headers,
        body: JSON.stringify({
          query: typeof args.query === "string" ? args.query : "",
          page_size: 15,
        }),
      });
      const data = await res.json();
      return res.ok ? { ok: true, results: data.results } : { ok: false, error: data };
    }
    if (name === "notion_read_page") {
      const pageId = String(args.pageId ?? "");
      const res = await fetch(
        `https://api.notion.com/v1/blocks/${pageId}/children?page_size=50`,
        { headers },
      );
      const data = await res.json();
      return res.ok ? { ok: true, blocks: data.results } : { ok: false, error: data };
    }
    if (name === "notion_create_page") {
      const parentPageId = String(args.parentPageId ?? "");
      const title = String(args.title ?? "Untitled");
      const content = typeof args.content === "string" ? args.content : "";
      const res = await fetch("https://api.notion.com/v1/pages", {
        method: "POST",
        headers,
        body: JSON.stringify({
          parent: { page_id: parentPageId },
          properties: {
            title: { title: [{ text: { content: title } }] },
          },
          ...(content
            ? {
                children: [
                  {
                    object: "block",
                    type: "paragraph",
                    paragraph: {
                      rich_text: [{ type: "text", text: { content } }],
                    },
                  },
                ],
              }
            : {}),
        }),
      });
      const data = await res.json();
      return res.ok ? { ok: true, page: data } : { ok: false, error: data };
    }
  }

  return { ok: false, error: `Unknown MCP tool: ${name}` };
}
