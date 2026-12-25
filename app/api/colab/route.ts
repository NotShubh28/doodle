import { NextResponse } from "next/server";
import {
  probeColabServer,
  readColabConfig,
  saveColabConfig,
} from "@/lib/colab-config";

export async function GET() {
  const config = readColabConfig();
  const probe = await probeColabServer(config);

  return NextResponse.json({
    baseUrl: config.baseUrl,
    hasApiKey: Boolean(config.apiKey),
    modelName: config.modelName,
    enabled: config.enabled,
    status: probe.status,
    models: probe.models,
    error: probe.error ?? null,
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    baseUrl?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    modelName?: string;
    enabled?: boolean;
  };

  const next = saveColabConfig({
    ...(body.baseUrl !== undefined ? { baseUrl: body.baseUrl } : {}),
    ...(body.clearApiKey
      ? { apiKey: "" }
      : body.apiKey !== undefined && body.apiKey.trim() !== ""
        ? { apiKey: body.apiKey }
        : {}),
    ...(body.modelName !== undefined ? { modelName: body.modelName } : {}),
    ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
  });

  const probe = await probeColabServer(next);

  return NextResponse.json({
    baseUrl: next.baseUrl,
    hasApiKey: Boolean(next.apiKey),
    modelName: next.modelName,
    enabled: next.enabled,
    status: probe.status,
    models: probe.models,
    error: probe.error ?? null,
  });
}
