import { readJsonStore, writeJsonStore } from "@/lib/doodle-store";

const COLAB_CONFIG_FILE = "colab-config.json";

export interface ColabConfig {
  baseUrl: string;
  apiKey: string;
  modelName: string;
  enabled: boolean;
}

export interface ColabDetectedModel {
  id: string;
  name: string;
}

export interface ColabProbeResult {
  status: "unconfigured" | "online" | "offline";
  models: ColabDetectedModel[];
  error?: string;
}

const DEFAULT_COLAB_CONFIG: ColabConfig = {
  baseUrl: "",
  apiKey: "",
  modelName: "",
  enabled: true,
};

export function normalizeColabBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (trimmed.endsWith("/v1")) return trimmed;
  return `${trimmed}/v1`;
}

export function readColabConfig(): ColabConfig {
  const stored = readJsonStore<Partial<ColabConfig>>(
    COLAB_CONFIG_FILE,
    DEFAULT_COLAB_CONFIG,
  );
  const envUrl = process.env.COLAB_LLM_URL?.trim() || "";
  const envKey = process.env.COLAB_LLM_API_KEY?.trim() || "";
  const envModel = process.env.COLAB_LLM_MODEL?.trim() || "";

  return {
    baseUrl: (stored.baseUrl ?? envUrl).trim(),
    apiKey: (stored.apiKey ?? envKey).trim(),
    modelName: (stored.modelName ?? envModel).trim(),
    enabled: stored.enabled ?? true,
  };
}

export function saveColabConfig(patch: Partial<ColabConfig>): ColabConfig {
  const current = readColabConfig();
  const next: ColabConfig = {
    baseUrl:
      patch.baseUrl !== undefined ? patch.baseUrl.trim() : current.baseUrl,
    apiKey: patch.apiKey !== undefined ? patch.apiKey.trim() : current.apiKey,
    modelName:
      patch.modelName !== undefined
        ? patch.modelName.trim()
        : current.modelName,
    enabled: patch.enabled !== undefined ? patch.enabled : current.enabled,
  };
  writeJsonStore(COLAB_CONFIG_FILE, next);
  return next;
}

export function formatColabModelName(id: string): string {
  const base = id.split("/").pop() || id;
  return base.replace(/\.gguf$/i, "");
}

export async function probeColabServer(
  configOverride?: ColabConfig,
): Promise<ColabProbeResult> {
  const config = configOverride ?? readColabConfig();
  const baseUrl = normalizeColabBaseUrl(config.baseUrl);
  if (!baseUrl || !config.enabled) {
    return { status: "unconfigured", models: [] };
  }

  try {
    const headers: Record<string, string> = {};
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }

    const res = await fetch(`${baseUrl}/models`, {
      headers,
      signal: AbortSignal.timeout(4500),
    });

    if (!res.ok) {
      return {
        status: "offline",
        models: [],
        error: `Colab server returned HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ id?: string; name?: string }>;
    };

    const rawItems = json.data ?? json.models ?? [];
    const seen = new Set<string>();
    const models: ColabDetectedModel[] = [];

    for (const item of rawItems) {
      const id = item.id?.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      models.push({
        id,
        name: formatColabModelName(id),
      });
    }

    if (models.length === 0 && config.modelName) {
      models.push({
        id: config.modelName,
        name: formatColabModelName(config.modelName),
      });
    }

    return { status: "online", models };
  } catch (err) {
    return {
      status: "offline",
      models: [],
      error:
        err instanceof Error ? err.message : "Could not reach Colab server",
    };
  }
}

export async function resolveColabTargetModel(
  requestedModelId?: string,
): Promise<string> {
  const clean = requestedModelId?.replace(/^colab:/, "").trim();
  if (clean && clean !== "default" && clean !== "colab") {
    return clean;
  }
  const config = readColabConfig();
  if (config.modelName) {
    return config.modelName;
  }
  const probe = await probeColabServer(config);
  if (probe.models.length > 0) {
    return probe.models[0]!.id;
  }
  return "default";
}

export async function generateColabChatCompletion(params: {
  systemInstruction: string;
  userPrompt: string;
  modelId?: string;
}): Promise<string> {
  const config = readColabConfig();
  const baseUrl = normalizeColabBaseUrl(config.baseUrl);
  if (!baseUrl || !config.enabled) {
    throw new Error("Google Colab backend URL is not configured.");
  }

  const targetModel = await resolveColabTargetModel(params.modelId);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: targetModel,
      messages: [
        { role: "system", content: params.systemInstruction },
        { role: "user", content: params.userPrompt },
      ],
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(120000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Colab server error (${res.status}): ${errText.slice(0, 200) || res.statusText}`,
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = data.choices?.[0]?.message?.content?.trim() || "";
  if (!reply) {
    throw new Error("Empty response from Google Colab model.");
  }
  return reply;
}
