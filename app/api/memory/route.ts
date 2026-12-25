import { NextResponse } from "next/server";
import { readJsonStore, writeJsonStore, type MemoryItem } from "@/lib/doodle-store";
import { syncMemoryMarkdown } from "@/lib/memory-tools";

const FILE = "memories.json";

export async function GET() {
  const memories = readJsonStore<MemoryItem[]>(FILE, []);
  syncMemoryMarkdown(memories);
  return NextResponse.json({ memories });
}

export async function POST(req: Request) {
  const body = (await req.json()) as { content?: string; category?: string };
  const content = body.content?.trim();
  if (!content) {
    return NextResponse.json({ error: "content is required" }, { status: 400 });
  }
  const memories = readJsonStore<MemoryItem[]>(FILE, []);
  const now = new Date().toISOString();
  const item: MemoryItem = {
    id: crypto.randomUUID(),
    content,
    category: body.category?.trim() || "general",
    enabled: true,
    createdAt: now,
    updatedAt: now,
  };
  memories.unshift(item);
  writeJsonStore(FILE, memories);
  syncMemoryMarkdown(memories);
  return NextResponse.json({ memory: item, memories });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as {
    id?: string;
    content?: string;
    category?: string;
    enabled?: boolean;
  };
  if (!body.id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }
  const memories = readJsonStore<MemoryItem[]>(FILE, []);
  const idx = memories.findIndex((m) => m.id === body.id);
  if (idx === -1) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const existing = memories[idx]!;
  memories[idx] = {
    ...existing,
    ...(typeof body.content === "string" ? { content: body.content.trim() } : {}),
    ...(typeof body.category === "string" ? { category: body.category.trim() } : {}),
    ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}),
    updatedAt: new Date().toISOString(),
  };
  writeJsonStore(FILE, memories);
  syncMemoryMarkdown(memories);
  return NextResponse.json({ memory: memories[idx], memories });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }
  const memories = readJsonStore<MemoryItem[]>(FILE, []);
  const next = memories.filter((m) => m.id !== id);
  writeJsonStore(FILE, next);
  syncMemoryMarkdown(next);
  return NextResponse.json({ memories: next });
}
