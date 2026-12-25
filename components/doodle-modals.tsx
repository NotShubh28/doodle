"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  BrainIcon,
  FileBarChart2Icon,
  PlugIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { DoodleModelSelector } from "@/components/doodle-model-selector";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  getStoredGoogleApiKey,
  getStoredGroqApiKey,
  getStoredOpenAiApiKey,
} from "@/lib/api-key-storage";

type MemoryItem = {
  id: string;
  content: string;
  category: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

type McpServerEntry = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  transport: "stdio" | "sse" | "http";
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
};

type PluginItem = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  triggerType: "schedule" | "manual" | "always";
  scheduleTime?: string;
  prompt: string;
  lastTriggeredDate?: string;
  createdAt: string;
};

export function MemorySidebarButton() {
  const [open, setOpen] = useState(false);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [query, setQuery] = useState("");
  const [newContent, setNewContent] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/memory");
      if (!res.ok) return;
      const data = await res.json();
      setMemories(Array.isArray(data.memories) ? data.memories : []);
    } catch {}
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const handleAdd = async () => {
    const content = newContent.trim();
    if (!content) return;
    const res = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, category: "manual" }),
    });
    if (res.ok) {
      const data = await res.json();
      setMemories(data.memories ?? []);
      setNewContent("");
    }
  };

  const handleToggle = async (item: MemoryItem) => {
    const res = await fetch("/api/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, enabled: !item.enabled }),
    });
    if (res.ok) {
      const data = await res.json();
      setMemories(data.memories ?? []);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/memory?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = await res.json();
      setMemories(data.memories ?? []);
    }
  };

  const filtered = memories.filter((m) =>
    m.content.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <>
      <SidebarMenuItem>
        <SidebarMenuButton onClick={() => setOpen(true)} tooltip="Memory">
          <BrainIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>Memory</span>
        </SidebarMenuButton>
      </SidebarMenuItem>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[82vh] flex-col gap-4 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BrainIcon className="size-4" />
              Memory
            </DialogTitle>
            <DialogDescription>
              Gemini silently extracts and updates important details in real time.
            </DialogDescription>
          </DialogHeader>

          <div className="flex gap-2">
            <input
              type="text"
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAdd();
              }}
              placeholder="Add a memory manually..."
              className="border-input bg-background flex-1 rounded-md border px-3 py-1.5 text-sm outline-none"
            />
            <Button type="button" size="sm" onClick={() => void handleAdd()}>
              <PlusIcon className="mr-1 size-3.5" />
              Add
            </Button>
          </div>

          <div className="relative">
            <SearchIcon className="text-muted-foreground absolute top-2.5 left-2.5 size-3.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search memories..."
              className="border-input bg-background w-full rounded-md border py-1.5 pr-3 pl-8 text-xs outline-none"
            />
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
            {filtered.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-xs">
                No memories saved yet.
              </p>
            ) : (
              filtered.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start justify-between gap-2 rounded-lg border p-2.5 text-xs"
                >
                  <div className="flex flex-1 flex-col gap-1">
                    <span className={m.enabled ? "" : "text-muted-foreground line-through"}>
                      {m.content}
                    </span>
                    <span className="text-muted-foreground text-[10px]">
                      {m.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant={m.enabled ? "secondary" : "outline"}
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => void handleToggle(m)}
                    >
                      {m.enabled ? "On" : "Off"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive size-6"
                      onClick={() => void handleDelete(m.id)}
                      aria-label="Delete memory"
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function McpSidebarButton() {
  const [open, setOpen] = useState(false);
  const [servers, setServers] = useState<McpServerEntry[]>([]);
  const [waState, setWaState] = useState<{
    status: "disconnected" | "connecting" | "qr" | "connected";
    qrDataUrl: string | null;
  }>({ status: "disconnected", qrDataUrl: null });
  const [discordState, setDiscordState] = useState<{
    status: "disconnected" | "connecting" | "connected" | "error";
    presenceStatus?: "online" | "dnd";
    model?: string;
    googleSearchEnabled?: boolean;
    gifRepliesEnabled?: boolean;
    hasGiphyKey?: boolean;
    imageGenEnabled?: boolean;
    kaggleImageUrl?: string;
    hasKaggleImageKey?: boolean;
    botUser: { id: string; username: string; globalName?: string } | null;
    guildCount: number;
    lastError: string | null;
  }>({
    status: "disconnected",
    presenceStatus: "online",
    model: "gemini-3.5-flash-lite",
    googleSearchEnabled: false,
    gifRepliesEnabled: false,
    hasGiphyKey: false,
    imageGenEnabled: true,
    kaggleImageUrl: "",
    hasKaggleImageKey: false,
    botUser: null,
    guildCount: 0,
    lastError: null,
  });

  const load = useCallback(async () => {
    try {
      const apiKey = getStoredGoogleApiKey();
      const openaiKey = getStoredOpenAiApiKey();
      const groqKey = getStoredGroqApiKey();
      const discordHeaders: Record<string, string> = {};
      if (apiKey) discordHeaders["x-google-api-key"] = apiKey;
      if (openaiKey) discordHeaders["x-openai-api-key"] = openaiKey;
      if (groqKey) discordHeaders["x-groq-api-key"] = groqKey;
      const [mcpRes, waRes, discordRes] = await Promise.all([
        fetch("/api/mcp"),
        fetch("/api/whatsapp"),
        fetch("/api/discord", {
          headers: discordHeaders,
        }),
      ]);
      if (mcpRes.ok) {
        const data = await mcpRes.json();
        setServers(Array.isArray(data.servers) ? data.servers : []);
      }
      if (waRes.ok) {
        setWaState(await waRes.json());
      }
      if (discordRes.ok) {
        setDiscordState(await discordRes.json());
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!open) return;
    void load();
    const timer = setInterval(() => {
      void fetch("/api/whatsapp")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setWaState(d);
        })
        .catch(() => {});
      void fetch("/api/discord")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setDiscordState(d);
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [open, load]);

  const updateServer = async (
    id: string,
    patch: Partial<McpServerEntry>,
  ) => {
    const apiKey = getStoredGoogleApiKey();
    const res = await fetch("/api/mcp", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "x-google-api-key": apiKey } : {}),
      },
      body: JSON.stringify({ id, ...patch }),
    });
    if (res.ok) {
      const data = await res.json();
      setServers(data.servers ?? []);
    }
  };

  const handleWaAction = async (action: "connect" | "disconnect") => {
    const res = await fetch("/api/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setWaState(await res.json());
    }
  };

  const handleDiscordAction = async (action: "connect" | "disconnect") => {
    const apiKey = getStoredGoogleApiKey();
    const openaiKey = getStoredOpenAiApiKey();
    const groqKey = getStoredGroqApiKey();
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "x-google-api-key": apiKey } : {}),
        ...(openaiKey ? { "x-openai-api-key": openaiKey } : {}),
        ...(groqKey ? { "x-groq-api-key": groqKey } : {}),
      },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  const handleDiscordModelChange = async (model: string) => {
    const apiKey = getStoredGoogleApiKey();
    const openaiKey = getStoredOpenAiApiKey();
    const groqKey = getStoredGroqApiKey();
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "x-google-api-key": apiKey } : {}),
        ...(openaiKey ? { "x-openai-api-key": openaiKey } : {}),
        ...(groqKey ? { "x-groq-api-key": groqKey } : {}),
      },
      body: JSON.stringify({ action: "set-model", model }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  const handleDiscordGoogleSearchToggle = async (enabled: boolean) => {
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set-google-search",
        googleSearchEnabled: enabled,
      }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  const handleDiscordGifRepliesToggle = async (enabled: boolean) => {
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set-gif-replies",
        gifRepliesEnabled: enabled,
      }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  const handleDiscordGiphyKeySave = async (giphyApiKey: string) => {
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set-giphy-key",
        giphyApiKey,
      }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  const handleDiscordImageGenToggle = async (enabled: boolean) => {
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set-image-gen",
        imageGenEnabled: enabled,
      }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  const handleDiscordKaggleImageUrlSave = async (kaggleImageUrl: string) => {
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set-kaggle-image-url",
        kaggleImageUrl,
      }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  const handleDiscordKaggleImageKeySave = async (kaggleImageApiKey: string) => {
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set-kaggle-image-key",
        kaggleImageApiKey,
      }),
    });
    if (res.ok) {
      setDiscordState(await res.json());
    }
  };

  return (
    <>
      <SidebarMenuItem>
        <SidebarMenuButton onClick={() => setOpen(true)} tooltip="MCP">
          <PlugIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>MCP</span>
        </SidebarMenuButton>
      </SidebarMenuItem>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[82vh] flex-col gap-4 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PlugIcon className="size-4" />
              MCP Connectors
            </DialogTitle>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
            {servers.map((srv) => {
              const envEntries = Object.entries(srv.env ?? {});
              const isWhatsApp = srv.id === "whatsapp";
              return (
                <div
                  key={srv.id}
                  className="flex flex-col gap-2 rounded-lg border p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{srv.name}</div>
                      <div className="text-muted-foreground text-[11px]">
                        {srv.description}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant={srv.enabled ? "default" : "outline"}
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() =>
                        void updateServer(srv.id, { enabled: !srv.enabled })
                      }
                    >
                      {srv.enabled ? "Enabled" : "Disabled"}
                    </Button>
                  </div>

                  {isWhatsApp ? (
                    <div className="flex flex-col gap-2 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground text-[11px]">
                          Status:{" "}
                          <strong className="text-foreground">
                            {waState.status === "connected"
                              ? "Linked"
                              : waState.status === "qr"
                                ? "Scan QR in WhatsApp → Linked Devices"
                                : waState.status === "connecting"
                                  ? "Connecting..."
                                  : "Not paired"}
                          </strong>
                        </span>
                        {waState.status === "connected" ? (
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => void handleWaAction("disconnect")}
                          >
                            Unlink
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => void handleWaAction("connect")}
                          >
                            Pair via QR Code
                          </Button>
                        )}
                      </div>
                      {waState.qrDataUrl && (
                        <div className="flex justify-center rounded-md bg-white p-2">
                          <img
                            src={waState.qrDataUrl}
                            alt="WhatsApp QR Code"
                            className="size-44"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {srv.id === "discord" && (
                        <div className="flex flex-col gap-1.5 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground text-[11px]">
                              Bot Status:{" "}
                              <strong className="text-foreground">
                                {discordState.status === "connected"
                                  ? `${discordState.presenceStatus === "dnd" ? "DND" : "Online"} as @${discordState.botUser?.username ?? "Doodle"} (${discordState.guildCount} server${discordState.guildCount === 1 ? "" : "s"})`
                                  : discordState.status === "connecting"
                                    ? "Connecting..."
                                    : discordState.status === "error"
                                      ? "Error"
                                      : "Disconnected"}
                              </strong>
                            </span>
                            {discordState.status === "connected" ||
                            discordState.status === "connecting" ? (
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                onClick={() =>
                                  void handleDiscordAction("disconnect")
                                }
                              >
                                Disconnect Bot
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                onClick={() =>
                                  void handleDiscordAction("connect")
                                }
                              >
                                Connect Bot
                              </Button>
                            )}
                          </div>
                          {discordState.lastError && (
                            <div className="text-destructive text-[11px]">
                              {discordState.lastError}
                            </div>
                          )}
                          <div className="flex items-center gap-2 pt-0.5">
                            <span className="text-muted-foreground w-32 shrink-0 text-[11px]">
                              Bot Model
                            </span>
                            <div className="min-w-0 flex-1">
                              <DoodleModelSelector
                                value={
                                  discordState.model || "gemini-3.5-flash-lite"
                                }
                                onValueChange={(next) =>
                                  void handleDiscordModelChange(next)
                                }
                                excludeLive
                                includeColabAuto
                                triggerVariant="outline"
                                triggerClassName="w-full justify-start"
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground w-32 shrink-0 text-[11px]">
                                Google Search
                              </span>
                              <span className="text-muted-foreground text-[11px]">
                                Ground replies with live web search
                              </span>
                            </div>
                            <Button
                              type="button"
                              variant={
                                discordState.googleSearchEnabled
                                  ? "default"
                                  : "outline"
                              }
                              size="sm"
                              className="h-6 px-2.5 text-[11px]"
                              onClick={() =>
                                void handleDiscordGoogleSearchToggle(
                                  !discordState.googleSearchEnabled,
                                )
                              }
                            >
                              {discordState.googleSearchEnabled
                                ? "Enabled"
                                : "Disabled"}
                            </Button>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground w-32 shrink-0 text-[11px]">
                                GIF Replies
                              </span>
                              <span className="text-muted-foreground text-[11px]">
                                Smart reaction GIFs when fitting
                              </span>
                            </div>
                            <Button
                              type="button"
                              variant={
                                discordState.gifRepliesEnabled
                                  ? "default"
                                  : "outline"
                              }
                              size="sm"
                              className="h-6 px-2.5 text-[11px]"
                              onClick={() =>
                                void handleDiscordGifRepliesToggle(
                                  !discordState.gifRepliesEnabled,
                                )
                              }
                            >
                              {discordState.gifRepliesEnabled
                                ? "Enabled"
                                : "Disabled"}
                            </Button>
                          </div>
                          <div className="flex items-center gap-2 pt-0.5">
                            <label className="text-muted-foreground w-32 shrink-0 text-[11px]">
                              GIPHY API Key
                            </label>
                            <input
                              type="password"
                              defaultValue=""
                              placeholder={
                                discordState.hasGiphyKey
                                  ? "Configured (paste new key to replace)"
                                  : "Paste GIPHY API Key..."
                              }
                              onBlur={(e) => {
                                const next = e.target.value.trim();
                                if (next) {
                                  void handleDiscordGiphyKeySave(next);
                                  e.target.value = "";
                                }
                              }}
                              className="border-input bg-background flex-1 rounded-md border px-2.5 py-1 text-xs outline-none"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground w-32 shrink-0 text-[11px]">
                                Create Image
                              </span>
                              <span className="text-muted-foreground text-[11px]">
                                /img &amp; AI image creation via Kaggle
                              </span>
                            </div>
                            <Button
                              type="button"
                              variant={
                                discordState.imageGenEnabled !== false
                                  ? "default"
                                  : "outline"
                              }
                              size="sm"
                              className="h-6 px-2.5 text-[11px]"
                              onClick={() =>
                                void handleDiscordImageGenToggle(
                                  discordState.imageGenEnabled === false,
                                )
                              }
                            >
                              {discordState.imageGenEnabled !== false
                                ? "Enabled"
                                : "Disabled"}
                            </Button>
                          </div>
                          <div className="flex items-center gap-2 pt-0.5">
                            <label className="text-muted-foreground w-32 shrink-0 text-[11px]">
                              Kaggle Image URL
                            </label>
                            <input
                              type="text"
                              key={discordState.kaggleImageUrl || "empty-kaggle-url"}
                              defaultValue={discordState.kaggleImageUrl || ""}
                              placeholder="https://xxxx.trycloudflare.com"
                              onBlur={(e) => {
                                const next = e.target.value.trim();
                                if (
                                  next !== (discordState.kaggleImageUrl || "")
                                ) {
                                  void handleDiscordKaggleImageUrlSave(next);
                                }
                              }}
                              className="border-input bg-background flex-1 rounded-md border px-2.5 py-1 text-xs outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-2 pt-0.5">
                            <label className="text-muted-foreground w-32 shrink-0 text-[11px]">
                              Kaggle Image Key
                            </label>
                            <input
                              type="password"
                              defaultValue=""
                              placeholder={
                                discordState.hasKaggleImageKey
                                  ? "Configured (paste new key to replace)"
                                  : "Optional Bearer secret..."
                              }
                              onBlur={(e) => {
                                const next = e.target.value.trim();
                                if (next) {
                                  void handleDiscordKaggleImageKeySave(next);
                                  e.target.value = "";
                                }
                              }}
                              className="border-input bg-background flex-1 rounded-md border px-2.5 py-1 text-xs outline-none"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground w-32 shrink-0 text-[11px]">
                                Social Intelligence
                              </span>
                              <span className="text-muted-foreground text-[11px]">
                                Auto behavioural &amp; group reports
                              </span>
                            </div>
                            <Link
                              href="/reports"
                              onClick={() => setOpen(false)}
                              className={buttonVariants({
                                variant: "secondary",
                                size: "sm",
                                className: "h-6 gap-1 px-2.5 text-[11px]",
                              })}
                            >
                              <FileBarChart2Icon className="size-3" />
                              Reports
                            </Link>
                          </div>
                        </div>
                      )}
                      {envEntries.map(([key, val]) => (
                        <div key={key} className="flex items-center gap-2">
                          <label className="text-muted-foreground w-32 shrink-0 text-[11px]">
                            {srv.id === "discord"
                              ? "Bot Token"
                              : srv.id === "notion"
                                ? "Integration Token"
                                : key}
                          </label>
                          <input
                            type="password"
                            defaultValue={val}
                            placeholder={
                              srv.id === "discord"
                                ? "Paste Discord Bot Token..."
                                : srv.id === "notion"
                                  ? "Paste Notion Integration Token..."
                                  : `Enter ${key}...`
                            }
                            onBlur={(e) => {
                              if (e.target.value !== val) {
                                void updateServer(srv.id, {
                                  env: { [key]: e.target.value },
                                });
                              }
                            }}
                            className="border-input bg-background flex-1 rounded-md border px-2.5 py-1 text-xs outline-none"
                          />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

