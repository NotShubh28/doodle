import { NextResponse } from "next/server";
import {
  executeMcpToolCall,
  getInteractionMcpTools,
  getMcpSystemPrompt,
  MCP_TOOL_NAMES,
} from "@/lib/mcp-tools";
import {
  executeMemoryToolCall,
  getInteractionMemoryTools,
  getMemorySystemPrompt,
  MEMORY_TOOL_NAMES,
} from "@/lib/memory-tools";

export async function GET() {
  const memoryPrompt = getMemorySystemPrompt();
  const mcpTools = getInteractionMcpTools();
  const declarations = [
    ...getInteractionMemoryTools(),
    ...mcpTools,
  ].map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: t.parameters,
  }));

  const mcpPrompt = getMcpSystemPrompt();

  return NextResponse.json({
    memoryPrompt,
    mcpPrompt,
    declarations,
    toolNames: declarations.map((d) => d.name),
  });
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    name?: string;
    args?: Record<string, unknown>;
  };
  const name = body.name ?? "";
  const args = body.args ?? {};

  if (MEMORY_TOOL_NAMES.has(name)) {
    return NextResponse.json(executeMemoryToolCall(name, args));
  }
  if (MCP_TOOL_NAMES.has(name)) {
    return NextResponse.json(await executeMcpToolCall(name, args));
  }
  return NextResponse.json(
    { ok: false, error: `Unknown live tool: ${name}` },
    { status: 400 },
  );
}
