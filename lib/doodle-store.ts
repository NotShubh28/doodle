import fs from "node:fs";
import path from "node:path";

const STORE_DIR = path.join(process.cwd(), ".doodle");

function ensureStoreDir() {
  if (!fs.existsSync(STORE_DIR)) {
    fs.mkdirSync(STORE_DIR, { recursive: true });
  }
}

export function readJsonStore<T>(filename: string, fallback: T): T {
  ensureStoreDir();
  const filePath = path.join(STORE_DIR, filename);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), "utf8");
    return fallback;
  }
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonStore<T>(filename: string, data: T): void {
  ensureStoreDir();
  const filePath = path.join(STORE_DIR, filename);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface McpServerEntry {
  id: "whatsapp" | "discord" | "notion" | string;
  name: string;
  description: string;
  enabled: boolean;
  transport: "stdio" | "sse" | "http";
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
}

export interface PluginItem {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  triggerType: "schedule" | "manual" | "always";
  scheduleTime?: string; // e.g. "07:00" (24h HH:mm)
  prompt: string;
  lastTriggeredDate?: string; // YYYY-MM-DD
  createdAt: string;
}

export const DEFAULT_MCP_SERVERS: McpServerEntry[] = [
  {
    id: "whatsapp",
    name: "WhatsApp",
    description: "Read and send WhatsApp messages via MCP",
    enabled: false,
    transport: "stdio",
    command: "npx",
    args: ["-y", "@lharries/whatsapp-mcp"],
    env: { WHATSAPP_TOKEN: "" },
  },
  {
    id: "discord",
    name: "Discord",
    description: "Read channels and send Discord messages via MCP",
    enabled: false,
    transport: "stdio",
    command: "npx",
    args: ["-y", "discord-mcp"],
    env: { DISCORD_TOKEN: "" },
  },
  {
    id: "notion",
    name: "Notion",
    description: "Search, read, and update Notion pages & databases",
    enabled: false,
    transport: "stdio",
    command: "npx",
    args: ["-y", "@notionhq/notion-mcp-server"],
    env: { NOTION_API_KEY: "" },
  },
];
