import { NextResponse } from "next/server";
import { startDiscordBot, stopDiscordBot } from "@/lib/discord-bot";
import {
  DEFAULT_MCP_SERVERS,
  readJsonStore,
  writeJsonStore,
  type McpServerEntry,
} from "@/lib/doodle-store";

const FILE = "mcp.json";

export async function GET() {
  const servers = readJsonStore<McpServerEntry[]>(FILE, DEFAULT_MCP_SERVERS);
  return NextResponse.json({ servers });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as Partial<McpServerEntry> & { id?: string };
  if (!body.id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }
  const servers = readJsonStore<McpServerEntry[]>(FILE, DEFAULT_MCP_SERVERS);
  const idx = servers.findIndex((s) => s.id === body.id);
  if (idx === -1) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  servers[idx] = {
    ...servers[idx]!,
    ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}),
    ...(typeof body.command === "string" ? { command: body.command } : {}),
    ...(Array.isArray(body.args) ? { args: body.args } : {}),
    ...(typeof body.url === "string" ? { url: body.url } : {}),
    ...(body.env ? { env: { ...servers[idx]!.env, ...body.env } } : {}),
  };
  writeJsonStore(FILE, servers);

  if (body.id === "discord") {
    const updated = servers[idx]!;
    const headerKey = req.headers.get("x-google-api-key")?.trim();
    if (!updated.enabled) {
      await stopDiscordBot();
    } else if (updated.env?.DISCORD_TOKEN?.trim()) {
      await startDiscordBot(headerKey);
    }
  }

  return NextResponse.json({ server: servers[idx], servers });
}
