import {
  createLocalStorageAdapter,
  type AsyncStorageLike,
} from "@assistant-ui/core/react";
import { getStoredGoogleApiKey } from "@/lib/api-key-storage";
import { ensureThreadMode, isValidThreadMode } from "@/lib/thread-metadata";

const LEGACY_THREADS_KEY = "doodle_saved_threads";
const MIGRATION_FLAG_KEY = "doodle_threads_migrated_v1";
const AUI_THREADS_KEY = "@assistant-ui:threads";
const AI_SDK_V6_FORMAT = "ai-sdk/v6";

type LegacyPart = {
  type: string;
  text?: string;
  toolCallId?: string;
  toolName?: string;
  args?: unknown;
  result?: unknown;
  isError?: boolean;
  [key: string]: unknown;
};

type LegacyThreadRecord = {
  id: string;
  title?: string;
  mode?: string;
  repo?: {
    messages?: Array<{
      parentId?: string | null;
      message?: {
        id: string;
        role: "user" | "assistant" | "system";
        content?: LegacyPart[];
      };
    }>;
  };
};

function convertLegacyParts(parts: LegacyPart[] = []): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];
  for (const part of parts) {
    if (part.type === "text" && typeof part.text === "string") {
      result.push({ type: "text", text: part.text });
    } else if (part.type === "reasoning" && typeof part.text === "string") {
      result.push({ type: "reasoning", text: part.text });
    } else if (
      part.type === "tool-call" &&
      typeof part.toolCallId === "string" &&
      typeof part.toolName === "string"
    ) {
      const hasResult = part.result !== undefined;
      result.push({
        type: `tool-${part.toolName}`,
        toolCallId: part.toolCallId,
        state: hasResult ? "output-available" : "input-available",
        input: part.args ?? {},
        ...(hasResult ? { output: part.result } : {}),
      });
    }
  }
  return result;
}

/**
 * Migrates threads previously saved under `doodle_saved_threads` into
 * `@assistant-ui`'s localStorage schema so existing conversations open cleanly.
 */
function migrateLegacyDoodleThreads(): void {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(MIGRATION_FLAG_KEY) === "1") return;
    const raw = window.localStorage.getItem(LEGACY_THREADS_KEY);
    if (!raw) {
      window.localStorage.setItem(MIGRATION_FLAG_KEY, "1");
      return;
    }

    const legacy = JSON.parse(raw) as LegacyThreadRecord[];
    if (!Array.isArray(legacy) || legacy.length === 0) {
      window.localStorage.setItem(MIGRATION_FLAG_KEY, "1");
      return;
    }

    const existingRaw = window.localStorage.getItem(AUI_THREADS_KEY);
    const existingThreads: Array<Record<string, unknown>> = existingRaw
      ? (JSON.parse(existingRaw) as Array<Record<string, unknown>>)
      : [];
    const existingIds = new Set(
      existingThreads
        .map((t) => (typeof t.remoteId === "string" ? t.remoteId : ""))
        .filter(Boolean),
    );

    for (const entry of legacy) {
      if (!entry?.id || existingIds.has(entry.id)) continue;
      existingIds.add(entry.id);

      const formattedKey = `@assistant-ui:formatted-messages:${JSON.stringify([
        entry.id,
        AI_SDK_V6_FORMAT,
      ])}`;

      const repoMessages = entry.repo?.messages ?? [];
      const formattedEntries = repoMessages
        .filter((item) => item?.message?.id && item.message.role)
        .map((item) => ({
          id: item.message!.id,
          parent_id: item.parentId ?? null,
          format: AI_SDK_V6_FORMAT,
          content: {
            role: item.message!.role,
            parts: convertLegacyParts(item.message!.content),
          },
        }));

      if (formattedEntries.length > 0 && !window.localStorage.getItem(formattedKey)) {
        window.localStorage.setItem(
          formattedKey,
          JSON.stringify({ messages: formattedEntries }),
        );
      }

      if (isValidThreadMode(entry.mode)) {
        ensureThreadMode(entry.id, entry.mode);
      }

      existingThreads.push({
        remoteId: entry.id,
        status: "regular",
        title: entry.title && entry.title !== "New Chat" ? entry.title : "New Chat",
        formats: formattedEntries.length > 0 ? [AI_SDK_V6_FORMAT] : [],
      });
    }

    window.localStorage.setItem(AUI_THREADS_KEY, JSON.stringify(existingThreads));
    window.localStorage.setItem(MIGRATION_FLAG_KEY, "1");
  } catch {
    // Ignore malformed legacy storage
  }
}

function createBrowserAsyncStorage(): AsyncStorageLike {
  return {
    async getItem(key) {
      if (typeof window === "undefined") return null;
      return window.localStorage.getItem(key);
    },
    async setItem(key, value) {
      if (typeof window === "undefined") return;
      window.localStorage.setItem(key, value);
    },
    async removeItem(key) {
      if (typeof window === "undefined") return;
      window.localStorage.removeItem(key);
    },
  };
}

export function createDoodleThreadListAdapter() {
  migrateLegacyDoodleThreads();

  return createLocalStorageAdapter({
    storage: createBrowserAsyncStorage(),
    titleGenerator: {
      async generateTitle(messages) {
        const firstUserMsg = messages.find((m) => m.role === "user");
        const firstTextPart = firstUserMsg?.content.find(
          (p): p is { type: "text"; text: string } => p.type === "text",
        );
        const text = firstTextPart?.text.trim();
        if (!text) return "New Chat";

        try {
          const apiKey = getStoredGoogleApiKey();
          const res = await fetch("/api/title", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(apiKey ? { "x-google-api-key": apiKey } : {}),
            },
            body: JSON.stringify({ message: text }),
          });
          if (res.ok) {
            const data = (await res.json()) as { title?: string };
            if (data?.title) return data.title;
          }
        } catch {
          // Fall back to truncated prompt text
        }

        return text.slice(0, 40) || "New Chat";
      },
    },
  });
}
