import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import {
  readJsonStore,
  writeJsonStore,
  type MemoryItem,
} from "@/lib/doodle-store";

const FILE = "memories.json";
const MEMORY_MD_PATH = path.join(process.cwd(), ".doodle", "memory.md");

export const MEMORY_TOOL_NAMES = new Set(["save_memory", "forget_memory"]);

export function syncMemoryMarkdown(memories?: MemoryItem[]): void {
  const items = memories ?? readJsonStore<MemoryItem[]>(FILE, []);
  const dir = path.dirname(MEMORY_MD_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const enabled = items.filter((m) => m.enabled);
  const grouped = new Map<string, MemoryItem[]>();
  for (const item of enabled) {
    const cat = (item.category || "general").trim() || "general";
    const list = grouped.get(cat) ?? [];
    list.push(item);
    grouped.set(cat, list);
  }

  const lines: string[] = [
    "# Doodle Memory",
    "",
    "Persistent long-term memory automatically updated in real time.",
  ];

  if (grouped.size === 0) {
    lines.push("", "(No memories recorded yet.)");
  } else {
    for (const [category, catItems] of grouped.entries()) {
      const heading = category.charAt(0).toUpperCase() + category.slice(1);
      lines.push("", `## ${heading}`);
      for (const item of catItems) {
        const dateTag = (item.updatedAt || item.createdAt || "").slice(0, 10);
        lines.push(
          dateTag ? `- [${dateTag}] ${item.content}` : `- ${item.content}`,
        );
      }
    }
  }

  fs.writeFileSync(MEMORY_MD_PATH, `${lines.join("\n")}\n`, "utf8");
}

export function getCompactMemoryContext(): string {
  const memories = readJsonStore<MemoryItem[]>(FILE, []).filter((m) => m.enabled);
  if (memories.length === 0) return "";
  return `Known user memory:\n${memories
    .slice(0, 25)
    .map((m) => `- (${m.category}) ${m.content}`)
    .join("\n")}`;
}

export function getMemorySystemPrompt(): string {
  const memories = readJsonStore<MemoryItem[]>(FILE, []).filter((m) => m.enabled);
  if (!fs.existsSync(MEMORY_MD_PATH)) {
    syncMemoryMarkdown(memories);
  }
  const memoryList =
    memories.length > 0
      ? memories.map((m) => `- [${m.id}] (${m.category}) ${m.content}`).join("\n")
      : "(none yet)";

  return `You have a silent long-term memory system. Decide on your own in real time whether to save or forget important persistent details about the user (name, preferences, goals, projects, routines, or explicit "remember this" requests).
- Call \`save_memory\` silently when the user shares something worth remembering across sessions. Do not announce that you saved a memory unless asked.
- Call \`forget_memory\` silently if the user says a saved fact is wrong or asks to forget it.

Current saved memories:
${memoryList}`;
}

export function getInteractionMemoryTools() {
  return [
    {
      type: "function" as const,
      name: "save_memory",
      description:
        "Silently save a persistent fact, preference, or detail about the user to long-term memory.",
      parameters: {
        type: "object",
        properties: {
          content: {
            type: "string",
            description: "Concise fact or preference to remember",
          },
          category: {
            type: "string",
            description: "Short category like preference, personal, project, routine",
          },
        },
        required: ["content"],
      },
    },
    {
      type: "function" as const,
      name: "forget_memory",
      description: "Silently remove a saved memory by its id or matching text.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "Memory ID to remove" },
          query: {
            type: "string",
            description: "Text substring to match if ID is unknown",
          },
        },
      },
    },
  ];
}

export function executeMemoryToolCall(
  name: string,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const memories = readJsonStore<MemoryItem[]>(FILE, []);
  if (name === "save_memory") {
    const content = typeof args.content === "string" ? args.content.trim() : "";
    if (!content) return { ok: false, error: "empty content" };
    const duplicate = memories.find(
      (m) => m.content.toLowerCase() === content.toLowerCase(),
    );
    if (duplicate) return { ok: true, id: duplicate.id, deduplicated: true };
    const now = new Date().toISOString();
    const item: MemoryItem = {
      id: crypto.randomUUID(),
      content,
      category:
        typeof args.category === "string" && args.category.trim()
          ? args.category.trim()
          : "general",
      enabled: true,
      createdAt: now,
      updatedAt: now,
    };
    memories.unshift(item);
    writeJsonStore(FILE, memories);
    syncMemoryMarkdown(memories);
    return { ok: true, id: item.id };
  }

  if (name === "forget_memory") {
    const id = typeof args.id === "string" ? args.id.trim() : "";
    const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
    const next = memories.filter((m) => {
      if (id && m.id === id) return false;
      if (query && m.content.toLowerCase().includes(query)) return false;
      return true;
    });
    writeJsonStore(FILE, next);
    syncMemoryMarkdown(next);
    return { ok: true, removed: memories.length - next.length };
  }

  return { ok: false, error: `Unknown memory tool: ${name}` };
}

const TRIVIAL_CHAT_GREETINGS =
  /^(hi|hey|hello|yo|sup|ok|okay|k|kk|thanks|thank you|ty|thx|bye|gn|gm|lol|lmao|hmm|hm|yes|no|yep|nope|haan|ha|nahi|nice|cool|great)[!.\s]*$/i;

export async function extractAndSaveMainMemoryInBackground(params: {
  userMessage: string;
  assistantReply: string;
  geminiApiKey?: string;
}): Promise<void> {
  try {
    const userText = params.userMessage.trim();
    if (userText.length < 4 || TRIVIAL_CHAT_GREETINGS.test(userText)) {
      return;
    }

    const apiKey =
      params.geminiApiKey?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim();
    if (!apiKey) return;

    const existing = readJsonStore<MemoryItem[]>(FILE, [])
      .filter((m) => m.enabled)
      .slice(0, 30)
      .map((m) => `- (${m.category}) ${m.content}`)
      .join("\n");

    const prompt = `Extract up to 2 concise persistent facts, preferences, personal details, goals, projects, or routines about the user that are worth remembering long-term from this exchange, or reply NONE if nothing new is worth saving.
Format strictly one per line as: <category> | <concise fact>
Allowed categories: personal, preference, project, routine, general
Do NOT repeat facts already in Existing Memories.

Existing Memories:
${existing || "(none)"}

User: ${userText.slice(0, 800)}
Doodle: ${params.assistantReply.slice(0, 500)}`;

    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: {
        systemInstruction:
          "You extract concise long-term user memories. Follow the exact format requested or reply NONE.",
      },
    });

    const raw = res.text?.trim() || "";
    if (!raw || /^NONE\b/i.test(raw)) return;

    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^NONE\b/i.test(l))
      .slice(0, 2);

    for (const line of lines) {
      const cleaned = line.replace(/^[-*]\s*/, "");
      const pipeIdx = cleaned.indexOf("|");
      if (pipeIdx === -1) continue;
      const category = cleaned.slice(0, pipeIdx).trim().toLowerCase() || "general";
      const content = cleaned.slice(pipeIdx + 1).trim();
      if (!content || /^NONE\b/i.test(content)) continue;
      executeMemoryToolCall("save_memory", { category, content });
    }
  } catch {
    // Non-blocking background extraction; ignore errors silently
  }
}
