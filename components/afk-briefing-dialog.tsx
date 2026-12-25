"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangleIcon,
  BotIcon,
  CheckIcon,
  Loader2Icon,
  MessageSquareIcon,
  RefreshCwIcon,
  SparklesIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { getStoredGoogleApiKey } from "@/lib/api-key-storage";
import type { DoodleActivityEvent } from "@/lib/doodle-activity";

const OPEN_BRIEFING_EVENT = "doodle-open-briefing";

export function BriefingSidebarButton() {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        onClick={() => window.dispatchEvent(new CustomEvent(OPEN_BRIEFING_EVENT))}
        tooltip="AFK Briefing"
      >
        <BotIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>Briefing</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

interface BriefingPayload {
  unreadCount: number;
  chats: DoodleActivityEvent[];
  fallbacks: DoodleActivityEvent[];
  errors: DoodleActivityEvent[];
  aiSummary: string | null;
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function AfkBriefingDialog() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<BriefingPayload | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const loadBriefing = useCallback(async (forceOpen: boolean) => {
    try {
      const briefingRes = await fetch("/api/briefing");
      if (!briefingRes.ok) return;
      const json = (await briefingRes.json()) as BriefingPayload;
      setData(json);
      if (!json.unreadCount && !forceOpen) return;

      setOpen(true);
      if (!json.unreadCount) return;

      setLoadingAi(true);
      const apiKey = getStoredGoogleApiKey();
      const aiRes = await fetch("/api/briefing?ai=1", {
        headers: apiKey ? { "x-google-api-key": apiKey } : undefined,
      });
      if (aiRes.ok) {
        const aiJson = (await aiRes.json()) as BriefingPayload;
        setData(aiJson);
      }
    } catch {
      // Ignore briefing fetch errors
    } finally {
      setLoadingAi(false);
    }
  }, []);

  useEffect(() => {
    void loadBriefing(false);
    const onOpenManual = () => {
      void loadBriefing(true);
    };
    window.addEventListener(OPEN_BRIEFING_EVENT, onOpenManual);
    return () => {
      window.removeEventListener(OPEN_BRIEFING_EVENT, onOpenManual);
    };
  }, [loadBriefing]);

  const handleDismiss = async () => {
    setOpen(false);
    if (!data?.unreadCount) return;
    setData((prev) => (prev ? { ...prev, unreadCount: 0 } : prev));
    try {
      await fetch("/api/briefing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss" }),
      });
    } catch {}
  };

  if (!data || (!open && data.unreadCount === 0)) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) void handleDismiss();
      }}
    >
      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BotIcon className="size-4 text-emerald-500" />
            Briefing
          </DialogTitle>
          {(data.fallbacks.length > 0 || data.errors.length > 0) && (
            <DialogDescription>
              {[
                data.fallbacks.length > 0
                  ? `${data.fallbacks.length} model switch${data.fallbacks.length === 1 ? "" : "es"}`
                  : null,
                data.errors.length > 0
                  ? `${data.errors.length} error${data.errors.length === 1 ? "" : "s"}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1 text-xs">
            <div className="bg-muted/40 flex flex-col gap-1.5 rounded-lg border p-3">
              <div className="flex items-center gap-1.5 font-medium">
                <SparklesIcon className="size-3.5 text-emerald-500" />
                <span>Assistant Summary</span>
                {loadingAi && (
                  <Loader2Icon
                    aria-label="Generating summary"
                    className="size-3.5 animate-spin text-emerald-500 motion-reduce:animate-none"
                  />
                )}
              </div>
              {data.aiSummary ? (
                <div className="text-foreground/90 whitespace-pre-wrap leading-relaxed">
                  {data.aiSummary}
                </div>
              ) : loadingAi ? (
                <div className="text-muted-foreground flex items-center gap-2">
                  <Loader2Icon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 animate-spin text-emerald-500 motion-reduce:animate-none"
                  />
                  <span>Summarizing what happened while you were away...</span>
                </div>
              ) : (
                <div className="text-muted-foreground">
                  Handled {data.chats.length} Discord message
                  {data.chats.length === 1 ? "" : "s"} with{" "}
                  {data.fallbacks.length} fallback switch
                  {data.fallbacks.length === 1 ? "" : "es"} and{" "}
                  {data.errors.length} error
                  {data.errors.length === 1 ? "" : "s"}.
                </div>
              )}
            </div>

            {data.errors.length > 0 && (
              <div className="border-destructive/40 bg-destructive/10 flex flex-col gap-1.5 rounded-lg border p-3">
                <div className="text-destructive flex items-center gap-1.5 font-medium">
                  <AlertTriangleIcon className="size-3.5" />
                  <span>Errors ({data.errors.length})</span>
                </div>
                {data.errors.map((err) => (
                  <div key={err.id} className="text-destructive/90 text-[11px]">
                    <span className="font-medium">
                      [{formatTime(err.timestamp)}]
                    </span>{" "}
                    {err.message}
                  </div>
                ))}
              </div>
            )}

            {data.fallbacks.length > 0 && (
              <div className="flex flex-col gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <div className="flex items-center gap-1.5 font-medium text-amber-500">
                  <RefreshCwIcon className="size-3.5" />
                  <span>Automatic Model Switches ({data.fallbacks.length})</span>
                </div>
                {data.fallbacks.map((fb) => (
                  <div key={fb.id} className="text-[11px]">
                    <span className="font-medium">
                      [{formatTime(fb.timestamp)}]
                    </span>{" "}
                    Switched <code>{fb.primaryModel}</code> →{" "}
                    <code>{fb.fallbackModel}</code>
                    {fb.locationLabel ? ` (${fb.locationLabel})` : ""}
                    {fb.reason ? ` — ${fb.reason}` : ""}
                  </div>
                ))}
              </div>
            )}

            {data.chats.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <MessageSquareIcon className="size-3.5" />
                  <span>Discord Activity ({data.chats.length})</span>
                </div>
                {data.chats.map((chat) => (
                  <div
                    key={chat.id}
                    className="flex flex-col gap-1 rounded-lg border p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {chat.locationLabel || "Discord"} · {chat.senderName}
                      </span>
                      <span className="text-muted-foreground text-[10px]">
                        {formatTime(chat.timestamp)} · {chat.modelUsed}
                      </span>
                    </div>
                    <div className="text-muted-foreground text-[11px]">
                      <strong className="text-foreground">User:</strong>{" "}
                      {chat.userMessage}
                    </div>
                    <div className="text-muted-foreground text-[11px]">
                      <strong className="text-foreground">Doodle:</strong>{" "}
                      {chat.botReply}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        <DialogFooter>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleDismiss()}
          >
            <CheckIcon className="mr-1.5 size-3.5" />
            Mark as read
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
