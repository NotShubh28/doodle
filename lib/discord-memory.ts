import fs from "node:fs";
import path from "node:path";

const STORE_DIR = path.join(process.cwd(), ".doodle");
const MEMORY_DIR = path.join(STORE_DIR, "discord-memory");
const DM_INDEX_PATH = path.join(STORE_DIR, "discord-dms.json");
const BOT_CONFIG_PATH = path.join(STORE_DIR, "discord-bot-config.json");

export interface DiscordMemoryContext {
  guildId?: string;
  channelId?: string;
  label?: string;
}

function ensureStoreDir() {
  if (!fs.existsSync(STORE_DIR)) {
    fs.mkdirSync(STORE_DIR, { recursive: true });
  }
}

function ensureMemoryDir() {
  ensureStoreDir();
  if (!fs.existsSync(MEMORY_DIR)) {
    fs.mkdirSync(MEMORY_DIR, { recursive: true });
  }
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function buildDefaultMemoryMd(context?: DiscordMemoryContext): string {
  const title = context?.guildId
    ? `Server: ${context.label || context.guildId}`
    : context?.channelId
      ? `DM: ${context.label || context.channelId}`
      : "Doodle Discord Bot Memory";

  return `# Doodle Memory (${title})

Persistent memory isolated to this ${context?.guildId ? "Discord server" : "DM conversation"}.

## People & Roles

## Context & Topics

## Decisions & Facts
`;
}

export function getDiscordMemoryFilePath(context?: DiscordMemoryContext): string {
  ensureMemoryDir();
  if (context?.guildId) {
    return path.join(MEMORY_DIR, `server-${sanitizeId(context.guildId)}.md`);
  }
  if (context?.channelId) {
    return path.join(MEMORY_DIR, `dm-${sanitizeId(context.channelId)}.md`);
  }
  return path.join(STORE_DIR, "discord-memory.md");
}

export function readDiscordMemory(context?: DiscordMemoryContext): string {
  ensureMemoryDir();
  if (!context?.guildId && !context?.channelId) {
    // Summarize all per-server / per-DM memory files if no specific context
    const files = fs
      .readdirSync(MEMORY_DIR)
      .filter((f) => f.endsWith(".md"))
      .sort();
    if (files.length === 0) {
      return "(No server or DM memories recorded yet.)";
    }
    return files
      .map((f) => fs.readFileSync(path.join(MEMORY_DIR, f), "utf8").trim())
      .join("\n\n---\n\n");
  }

  const filePath = getDiscordMemoryFilePath(context);
  if (!fs.existsSync(filePath)) {
    const initial = buildDefaultMemoryMd(context);
    fs.writeFileSync(filePath, initial, "utf8");
    return initial;
  }
  try {
    const content = fs.readFileSync(filePath, "utf8");
    return content.trim() ? content : buildDefaultMemoryMd(context);
  } catch {
    return buildDefaultMemoryMd(context);
  }
}

export function appendDiscordMemory(
  context: DiscordMemoryContext,
  section: string,
  entry: string,
): { ok: boolean; deduplicated?: boolean; section: string; entry: string } {
  const cleanEntry = entry.trim().replace(/\r?\n+/g, " ");
  if (!cleanEntry) {
    return { ok: false, section, entry: cleanEntry };
  }

  const filePath = getDiscordMemoryFilePath(context);
  const current = readDiscordMemory(context);
  const normalizedLower = cleanEntry.toLowerCase();
  const existingLines = current.split(/\r?\n/);

  const alreadyExists = existingLines.some((line) => {
    const stripped = line
      .replace(/^-\s*(\[\d{4}-\d{2}-\d{2}\]\s*)?/, "")
      .trim()
      .toLowerCase();
    return stripped === normalizedLower;
  });
  if (alreadyExists) {
    return { ok: true, deduplicated: true, section, entry: cleanEntry };
  }

  const sectionTitle = section.trim() || "Decisions & Facts";
  const dateTag = new Date().toISOString().slice(0, 10);
  const bulletLine = `- [${dateTag}] ${cleanEntry}`;
  const headingPattern = new RegExp(
    `^##\\s+${sectionTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`,
    "i",
  );

  const headingIdx = existingLines.findIndex((line) =>
    headingPattern.test(line.trim()),
  );

  if (headingIdx === -1) {
    const updated = `${current.trimEnd()}\n\n## ${sectionTitle}\n${bulletLine}\n`;
    fs.writeFileSync(filePath, updated, "utf8");
  } else {
    let insertIdx = headingIdx + 1;
    while (
      insertIdx < existingLines.length &&
      !existingLines[insertIdx]!.trimStart().startsWith("## ")
    ) {
      insertIdx++;
    }
    while (
      insertIdx > headingIdx + 1 &&
      existingLines[insertIdx - 1]!.trim() === ""
    ) {
      insertIdx--;
    }
    existingLines.splice(insertIdx, 0, bulletLine);
    fs.writeFileSync(
      filePath,
      `${existingLines.join("\n").trimEnd()}\n`,
      "utf8",
    );
  }

  return { ok: true, section: sectionTitle, entry: cleanEntry };
}

export function forgetDiscordMemory(
  context: DiscordMemoryContext,
  query: string,
): { ok: boolean; removed: number } {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) {
    return { ok: false, removed: 0 };
  }

  const filePath = getDiscordMemoryFilePath(context);
  const current = readDiscordMemory(context);
  const lines = current.split(/\r?\n/);
  let removed = 0;

  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (
      trimmed.startsWith("- ") &&
      trimmed.toLowerCase().includes(cleanQuery)
    ) {
      removed++;
      return false;
    }
    return true;
  });

  if (removed > 0) {
    fs.writeFileSync(
      filePath,
      `${filtered.join("\n").trimEnd()}\n`,
      "utf8",
    );
  }

  return { ok: true, removed };
}

export function countDiscordMemoryBullets(content: string): number {
  return content
    .split(/\r?\n/)
    .filter((line) => line.trimStart().startsWith("- ")).length;
}

export function needsDiscordMemoryCompaction(
  context: DiscordMemoryContext,
  maxBullets = 35,
  maxChars = 3500,
): boolean {
  const content = readDiscordMemory(context);
  return (
    countDiscordMemoryBullets(content) > maxBullets || content.length > maxChars
  );
}

export function replaceDiscordMemory(
  context: DiscordMemoryContext,
  nextContent: string,
): boolean {
  const trimmed = nextContent.trim();
  if (!trimmed || !trimmed.includes("## ")) {
    return false;
  }
  const filePath = getDiscordMemoryFilePath(context);
  fs.writeFileSync(filePath, `${trimmed}\n`, "utf8");
  return true;
}

export interface DiscordDmRecord {
  channelId: string;
  userId: string;
  username: string;
  lastMessageAt: string;
}

export function listDiscordDms(): DiscordDmRecord[] {
  ensureStoreDir();
  if (!fs.existsSync(DM_INDEX_PATH)) return [];
  try {
    const raw = fs.readFileSync(DM_INDEX_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DiscordDmRecord[]) : [];
  } catch {
    return [];
  }
}

export function recordDiscordDm(record: DiscordDmRecord): void {
  ensureStoreDir();
  const list = listDiscordDms();
  const idx = list.findIndex((d) => d.channelId === record.channelId);
  if (idx >= 0) {
    list[idx] = { ...list[idx]!, ...record };
  } else {
    list.unshift(record);
  }
  const trimmed = list.slice(0, 200);
  fs.writeFileSync(DM_INDEX_PATH, JSON.stringify(trimmed, null, 2), "utf8");
}

export const DEFAULT_DISCORD_BOT_MODEL = "gemini-3.5-flash-lite";

interface DiscordBotConfig {
  geminiApiKey?: string;
  openaiApiKey?: string;
  groqApiKey?: string;
  giphyApiKey?: string;
  model?: string;
  googleSearchEnabled?: boolean;
  gifRepliesEnabled?: boolean;
  imageGenEnabled?: boolean;
  kaggleImageUrl?: string;
  kaggleImageApiKey?: string;
  ownerId?: string;
  ownerAliases?: string[];
}

export function readDiscordBotConfig(): DiscordBotConfig {
  ensureStoreDir();
  if (!fs.existsSync(BOT_CONFIG_PATH)) return {};
  try {
    return JSON.parse(
      fs.readFileSync(BOT_CONFIG_PATH, "utf8"),
    ) as DiscordBotConfig;
  } catch {
    return {};
  }
}

export function saveDiscordBotGeminiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (!trimmed) return;
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (current.geminiApiKey === trimmed) return;
  fs.writeFileSync(
    BOT_CONFIG_PATH,
    JSON.stringify({ ...current, geminiApiKey: trimmed }, null, 2),
    "utf8",
  );
}

export function getDiscordBotGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    readDiscordBotConfig().geminiApiKey?.trim() ||
    ""
  );
}

export function saveDiscordBotOpenAiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (!trimmed) return;
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (current.openaiApiKey === trimmed) return;
  fs.writeFileSync(
    BOT_CONFIG_PATH,
    JSON.stringify({ ...current, openaiApiKey: trimmed }, null, 2),
    "utf8",
  );
}

export function getDiscordBotOpenAiKey(): string {
  return (
    process.env.OPENAI_API_KEY?.trim() ||
    readDiscordBotConfig().openaiApiKey?.trim() ||
    ""
  );
}

export function saveDiscordBotGroqKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (!trimmed) return;
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (current.groqApiKey === trimmed) return;
  fs.writeFileSync(
    BOT_CONFIG_PATH,
    JSON.stringify({ ...current, groqApiKey: trimmed }, null, 2),
    "utf8",
  );
}

export function getDiscordBotGroqKey(): string {
  return (
    process.env.GROQ_API_KEY?.trim() ||
    readDiscordBotConfig().groqApiKey?.trim() ||
    ""
  );
}

export function getDiscordBotModel(): string {
  return readDiscordBotConfig().model?.trim() || DEFAULT_DISCORD_BOT_MODEL;
}

export function saveDiscordBotModel(model: string): string {
  const trimmed = model.trim() || DEFAULT_DISCORD_BOT_MODEL;
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (current.model !== trimmed) {
    fs.writeFileSync(
      BOT_CONFIG_PATH,
      JSON.stringify({ ...current, model: trimmed }, null, 2),
      "utf8",
    );
  }
  return trimmed;
}

export function getDiscordBotGoogleSearchEnabled(): boolean {
  return Boolean(readDiscordBotConfig().googleSearchEnabled);
}

export function saveDiscordBotGoogleSearchEnabled(enabled: boolean): boolean {
  const next = Boolean(enabled);
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (Boolean(current.googleSearchEnabled) !== next) {
    fs.writeFileSync(
      BOT_CONFIG_PATH,
      JSON.stringify({ ...current, googleSearchEnabled: next }, null, 2),
      "utf8",
    );
  }
  return next;
}

export function getDiscordBotGifRepliesEnabled(): boolean {
  return Boolean(readDiscordBotConfig().gifRepliesEnabled);
}

export function saveDiscordBotGifRepliesEnabled(enabled: boolean): boolean {
  const next = Boolean(enabled);
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (Boolean(current.gifRepliesEnabled) !== next) {
    fs.writeFileSync(
      BOT_CONFIG_PATH,
      JSON.stringify({ ...current, gifRepliesEnabled: next }, null, 2),
      "utf8",
    );
  }
  return next;
}

export function saveDiscordBotGiphyKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if ((current.giphyApiKey ?? "") === trimmed) return;
  fs.writeFileSync(
    BOT_CONFIG_PATH,
    JSON.stringify({ ...current, giphyApiKey: trimmed }, null, 2),
    "utf8",
  );
}

export function getDiscordBotGiphyKey(): string {
  return (
    process.env.GIPHY_API_KEY?.trim() ||
    readDiscordBotConfig().giphyApiKey?.trim() ||
    ""
  );
}

export function getDiscordBotImageGenEnabled(): boolean {
  const stored = readDiscordBotConfig().imageGenEnabled;
  return stored === undefined ? true : Boolean(stored);
}

export function saveDiscordBotImageGenEnabled(enabled: boolean): boolean {
  const next = Boolean(enabled);
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (current.imageGenEnabled !== next) {
    fs.writeFileSync(
      BOT_CONFIG_PATH,
      JSON.stringify({ ...current, imageGenEnabled: next }, null, 2),
      "utf8",
    );
  }
  return next;
}

export function getDiscordBotKaggleImageUrl(): string {
  return (
    process.env.KAGGLE_IMAGE_URL?.trim() ||
    readDiscordBotConfig().kaggleImageUrl?.trim() ||
    ""
  );
}

export function saveDiscordBotKaggleImageUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if ((current.kaggleImageUrl ?? "") !== trimmed) {
    fs.writeFileSync(
      BOT_CONFIG_PATH,
      JSON.stringify({ ...current, kaggleImageUrl: trimmed }, null, 2),
      "utf8",
    );
  }
  return trimmed;
}

export function getDiscordBotKaggleImageKey(): string {
  return (
    process.env.KAGGLE_IMAGE_API_KEY?.trim() ||
    readDiscordBotConfig().kaggleImageApiKey?.trim() ||
    ""
  );
}

export function saveDiscordBotKaggleImageKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if ((current.kaggleImageApiKey ?? "") === trimmed) return;
  fs.writeFileSync(
    BOT_CONFIG_PATH,
    JSON.stringify({ ...current, kaggleImageApiKey: trimmed }, null, 2),
    "utf8",
  );
}

export function getDiscordBotOwnerId(): string {
  return (
    process.env.DISCORD_OWNER_ID?.trim() ||
    readDiscordBotConfig().ownerId?.trim() ||
    ""
  );
}

export function saveDiscordBotOwnerId(ownerId: string): void {
  const trimmed = ownerId.trim();
  if (!trimmed) return;
  ensureStoreDir();
  const current = readDiscordBotConfig();
  if (current.ownerId === trimmed) return;
  fs.writeFileSync(
    BOT_CONFIG_PATH,
    JSON.stringify({ ...current, ownerId: trimmed }, null, 2),
    "utf8",
  );
}

export function getDiscordBotOwnerAliases(): string[] {
  const envAliases = (process.env.DISCORD_OWNER_ALIASES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const configAliases = Array.isArray(readDiscordBotConfig().ownerAliases)
    ? readDiscordBotConfig().ownerAliases!.map((s) => s.trim()).filter(Boolean)
    : [];
  return Array.from(new Set([...envAliases, ...configAliases]));
}

export function saveDiscordBotOwnerAliases(aliases: string[]): string[] {
  const cleaned = Array.from(
    new Set(aliases.map((s) => s.trim()).filter(Boolean)),
  );
  ensureStoreDir();
  const current = readDiscordBotConfig();
  fs.writeFileSync(
    BOT_CONFIG_PATH,
    JSON.stringify({ ...current, ownerAliases: cleaned }, null, 2),
    "utf8",
  );
  return cleaned;
}
