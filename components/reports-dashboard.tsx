"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIcon,
  ArrowLeftIcon,
  BrainCircuitIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CopyIcon,
  EyeOffIcon,
  FileTextIcon,
  GitBranchIcon,
  HistoryIcon,
  Loader2Icon,
  MessageSquareTextIcon,
  NetworkIcon,
  PauseIcon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  Trash2Icon,
  TrendingUpIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { DoodleModelSelector } from "@/components/doodle-model-selector";
import { NeuralNetworkMap } from "@/components/neural-network-map";
import { ThemeToggle } from "@/components/theme-toggle";
import { TooltipIconButton } from "@/components/tooltip-icon-button";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  getStoredGoogleApiKey,
  getStoredGroqApiKey,
  getStoredOpenAiApiKey,
} from "@/lib/api-key-storage";
import type {
  ConfidenceLevel,
  MemberIntelligenceProfile,
  ServerReportConfig,
  ServerSocialIntelligenceStore,
  SocialIntelligenceReport,
} from "@/lib/discord-reports";

type DashboardTab =
  | "neural-map"
  | "overview"
  | "behaviour"
  | "relationships"
  | "patterns"
  | "conversations"
  | "reports"
  | "members"
  | "timeline"
  | "research-log";

interface GuildSummary {
  id: string;
  name: string;
  connected: boolean;
}

interface ReportsApiResponse {
  botStatus: string;
  guilds: GuildSummary[];
  configs: Record<string, ServerReportConfig>;
  activeGuildId: string | null;
  activeStore: ServerSocialIntelligenceStore | null;
  memoryMd: string;
  surveyData: {
    detectedVibe?: string;
    users?: Record<
      string,
      {
        userId?: string;
        username?: string;
        displayName?: string;
        languageTone?: string;
        personalityTraits?: string[];
        psychologyInsights?: string[];
        habitsAndPreferences?: string[];
        socialDynamics?: string[];
        totalVotes?: number;
      }
    >;
    recentQuestions?: string[];
  } | null;
}

const INTERVAL_PRESETS = [
  { label: "15m", minutes: 15 },
  { label: "30m", minutes: 30 },
  { label: "1h", minutes: 60 },
  { label: "2h", minutes: 120 },
  { label: "6h", minutes: 360 },
  { label: "12h", minutes: 720 },
  { label: "24h", minutes: 1440 },
];

const TABS: Array<{
  id: DashboardTab;
  label: string;
  fullLabel: string;
  icon: typeof ActivityIcon;
}> = [
  { id: "neural-map", label: "Neural Map", fullLabel: "Neural Map", icon: SparklesIcon },
  { id: "overview", label: "Overview", fullLabel: "Group Overview", icon: ActivityIcon },
  { id: "behaviour", label: "Behaviour", fullLabel: "Behaviour Lab", icon: BrainCircuitIcon },
  { id: "relationships", label: "Network", fullLabel: "Relationship Map", icon: NetworkIcon },
  { id: "patterns", label: "Patterns", fullLabel: "Pattern Tracker", icon: TrendingUpIcon },
  { id: "conversations", label: "Conversations", fullLabel: "Conversation Lab", icon: MessageSquareTextIcon },
  { id: "reports", label: "Reports", fullLabel: "Research Reports", icon: FileTextIcon },
  { id: "members", label: "Members", fullLabel: "Member Profiles", icon: UsersIcon },
  { id: "timeline", label: "Timeline", fullLabel: "Behavioural Timeline", icon: HistoryIcon },
  { id: "research-log", label: "Log", fullLabel: "AI Research Log", icon: GitBranchIcon },
];

function getApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const google = getStoredGoogleApiKey();
  const openai = getStoredOpenAiApiKey();
  const groq = getStoredGroqApiKey();
  if (google) headers["x-google-api-key"] = google;
  if (openai) headers["x-openai-api-key"] = openai;
  if (groq) headers["x-groq-api-key"] = groq;
  return headers;
}

function formatCountdown(nextRunAt: string | null, nowMs: number): string {
  if (!nextRunAt) return "Paused";
  if (nowMs <= 0) return "...";
  const target = Date.parse(nextRunAt);
  if (!Number.isFinite(target)) return "Paused";
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return "Soon";
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function confidenceBadgeClass(c: ConfidenceLevel): string {
  if (c === "High") {
    return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25";
  }
  if (c === "Low") {
    return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25";
  }
  return "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "?";
}

export function ReportsDashboard() {
  const [data, setData] = useState<ReportsApiResponse | null>(null);
  const [selectedGuildId, setSelectedGuildId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<DashboardTab>("neural-map");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runningNow, setRunningNow] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [schedulerOpen, setSchedulerOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [customMinutes, setCustomMinutes] = useState<string>("60");
  const [nowMs, setNowMs] = useState<number>(0);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState<string>("");
  const [memberNoteDrafts, setMemberNoteDrafts] = useState<
    Record<string, string>
  >({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<string>("all");

  const copyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  }, []);

  const fetchDashboard = useCallback(
    async (guildIdOverride?: string, silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const target = guildIdOverride ?? selectedGuildId;
        const qs = target ? `?guildId=${encodeURIComponent(target)}` : "";
        const res = await fetch(`/api/discord/reports${qs}`, {
          headers: getApiHeaders(),
        });
        if (!res.ok) {
          throw new Error(`Failed to load reports (${res.status})`);
        }
        const json = (await res.json()) as ReportsApiResponse;
        setData(json);
        if (json.activeGuildId) {
          setSelectedGuildId(json.activeGuildId);
          try {
            window.localStorage.setItem(
              "doodle-reports-selected-guild",
              json.activeGuildId,
            );
          } catch {
            // ignore storage errors
          }
          const cfg = json.configs[json.activeGuildId];
          if (cfg) {
            setCustomMinutes(String(cfg.intervalMinutes));
          }
        }
        setErrorMsg(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
        if (!silent) setRefreshing(false);
      }
    },
    [selectedGuildId],
  );

  useEffect(() => {
    let cancelled = false;
    let savedGuild = "";
    try {
      savedGuild =
        window.localStorage.getItem("doodle-reports-selected-guild") || "";
    } catch {
      savedGuild = "";
    }
    const qs = savedGuild
      ? `?guildId=${encodeURIComponent(savedGuild)}`
      : "";
    fetch(`/api/discord/reports${qs}`, { headers: getApiHeaders() })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Failed to load reports (${res.status})`);
        return (await res.json()) as ReportsApiResponse;
      })
      .then((json) => {
        if (cancelled) return;
        setData(json);
        if (json.activeGuildId) {
          setSelectedGuildId(json.activeGuildId);
          try {
            window.localStorage.setItem(
              "doodle-reports-selected-guild",
              json.activeGuildId,
            );
          } catch {
            // ignore storage errors
          }
          const cfg = json.configs[json.activeGuildId];
          if (cfg) setCustomMinutes(String(cfg.intervalMinutes));
        }
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const initTimer = setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const ticker = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    const poller = setInterval(() => {
      void fetchDashboard(undefined, true);
    }, 15_000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(ticker);
      clearInterval(poller);
    };
  }, [fetchDashboard]);

  const activeConfig = useMemo(() => {
    if (!data || !selectedGuildId) return null;
    return data.configs[selectedGuildId] ?? null;
  }, [data, selectedGuildId]);

  const store = data?.activeStore ?? null;
  const membersList = useMemo(() => {
    if (!store) return [];
    return Object.values(store.members).sort(
      (a, b) => b.messageCount - a.messageCount,
    );
  }, [store]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return membersList;
    return membersList.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.socialRoles.some((r) => r.toLowerCase().includes(q)),
    );
  }, [membersList, memberSearch]);

  const activeReport: SocialIntelligenceReport | null = useMemo(() => {
    if (!store || store.reports.length === 0) return null;
    return (
      store.reports.find((r) => r.id === selectedReportId) ?? store.reports[0]!
    );
  }, [store, selectedReportId]);

  const activeMember: MemberIntelligenceProfile | null = useMemo(() => {
    if (!membersList.length) return null;
    return (
      membersList.find((m) => m.userId === selectedMemberId) ?? membersList[0]!
    );
  }, [membersList, selectedMemberId]);

  const saveConfig = async (patch: {
    enabled?: boolean;
    intervalMinutes?: number;
    model?: string;
  }) => {
    if (!selectedGuildId) return;
    setSavingConfig(true);
    setStatusMsg(null);
    try {
      const guildObj = data?.guilds.find((g) => g.id === selectedGuildId);
      const res = await fetch("/api/discord/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getApiHeaders(),
        },
        body: JSON.stringify({
          action: "save-config",
          guildId: selectedGuildId,
          guildName: guildObj?.name,
          ...patch,
        }),
      });
      if (!res.ok) throw new Error("Failed to save schedule config");
      await fetchDashboard(selectedGuildId, true);
      setStatusMsg("Schedule updated.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunNow = async () => {
    if (!selectedGuildId || runningNow || resetting) return;
    setRunningNow(true);
    setErrorMsg(null);
    setStatusMsg("Scanning memory, survey & unscanned messages...");
    try {
      const guildObj = data?.guilds.find((g) => g.id === selectedGuildId);
      const res = await fetch("/api/discord/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getApiHeaders(),
        },
        body: JSON.stringify({
          action: "run-now",
          guildId: selectedGuildId,
          guildName: guildObj?.name,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        store?: ServerSocialIntelligenceStore;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.message || "Report generation failed");
      }
      await fetchDashboard(selectedGuildId, true);
      if (json.store?.reports[0]) {
        setSelectedReportId(json.store.reports[0].id);
      }
      setStatusMsg("New Social Intelligence report generated.");
      setActiveTab("reports");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatusMsg(null);
    } finally {
      setRunningNow(false);
    }
  };

  const handleResetAndRescan = async () => {
    if (!selectedGuildId || resetting || runningNow) return;
    setResetting(true);
    setErrorMsg(null);
    setStatusMsg("Resetting server data and running a fresh full scan...");
    try {
      const clearRes = await fetch("/api/discord/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getApiHeaders(),
        },
        body: JSON.stringify({
          action: "clear-server-data",
          guildId: selectedGuildId,
          guildName: activeConfig?.guildName,
        }),
      });
      if (!clearRes.ok) {
        throw new Error(`Failed to reset server data (${clearRes.status})`);
      }

      const scanRes = await fetch("/api/discord/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getApiHeaders(),
        },
        body: JSON.stringify({
          action: "run-now",
          guildId: selectedGuildId,
        }),
      });
      const scanJson = (await scanRes.json()) as {
        ok?: boolean;
        message?: string;
        store?: ServerSocialIntelligenceStore;
      };
      if (!scanRes.ok || !scanJson.ok) {
        throw new Error(scanJson.message || "Fresh scan failed after reset");
      }
      await fetchDashboard(selectedGuildId, true);
      if (scanJson.store?.reports[0]) {
        setSelectedReportId(scanJson.store.reports[0].id);
      } else {
        setSelectedReportId(null);
      }
      setStatusMsg("Server report reset and fresh full scan completed.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatusMsg(null);
    } finally {
      setResetting(false);
    }
  };

  const handleMemberAction = async (
    action: "update-member" | "toggle-opt-out" | "delete-member",
    userId: string,
    extra?: Record<string, unknown>,
  ) => {
    if (!selectedGuildId) return;
    try {
      const res = await fetch("/api/discord/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getApiHeaders(),
        },
        body: JSON.stringify({
          action,
          guildId: selectedGuildId,
          userId,
          ...extra,
        }),
      });
      if (!res.ok) throw new Error("Failed to update member");
      await fetchDashboard(selectedGuildId, true);
      setStatusMsg("Member profile updated.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!selectedGuildId) return;
    try {
      await fetch("/api/discord/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          action: "delete-report",
          guildId: selectedGuildId,
          reportId,
        }),
      });
      setSelectedReportId(null);
      await fetchDashboard(selectedGuildId, true);
      setStatusMsg("Report deleted.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const graphLayout = useMemo(() => {
    const nodes = membersList.slice(0, 14);
    const cx = 260;
    const cy = 190;
    const r = Math.min(145, 70 + nodes.length * 8);
    const posMap = new Map<string, { x: number; y: number; name: string }>();
    nodes.forEach((m, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, nodes.length) - Math.PI / 2;
      posMap.set(m.userId, {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
        name: m.displayName || m.username,
      });
      posMap.set(m.username.toLowerCase(), {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
        name: m.displayName || m.username,
      });
    });
    return { nodes, posMap };
  }, [membersList]);

  if (loading && !data) {
    return (
      <div className="bg-background text-foreground flex min-h-screen items-center justify-center">
        <div className="text-muted-foreground flex items-center gap-2.5 text-xs tracking-wide">
          <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
          <span>Loading Social Intelligence…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-background text-foreground min-h-screen selection:bg-primary/15">
      {/* Minimal Glass Header */}
      <header className="border-border/60 bg-background/80 sticky top-0 z-30 border-b backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Brand / Back */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Link
                    href="/"
                    aria-label="Back to Doodle"
                    className="text-muted-foreground hover:text-foreground hover:bg-muted/70 inline-flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors"
                  >
                    <ArrowLeftIcon className="size-4" aria-hidden="true" />
                    <span className="sr-only">Back to Doodle</span>
                  </Link>
                }
              />
              <TooltipContent side="bottom">Back to Doodle</TooltipContent>
            </Tooltip>

            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-sm font-semibold tracking-tight sm:text-[15px]">
                Social Intelligence
              </h1>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <span
                      tabIndex={0}
                      className="inline-flex size-6 shrink-0 cursor-default items-center justify-center rounded-full border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      aria-label="Silent Passive Mode active"
                    >
                      <EyeOffIcon className="size-3" aria-hidden="true" />
                    </span>
                  }
                />
                <TooltipContent side="bottom">
                  Silent Passive Mode — Discord + Memory + Survey
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* Right Toolbar */}
          <div
            role="toolbar"
            aria-label="Report controls"
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <select
                aria-label="Select Discord server"
                value={selectedGuildId}
                onChange={(e) => {
                  setSelectedGuildId(e.target.value);
                  setSelectedReportId(null);
                  setSelectedMemberId(null);
                  void fetchDashboard(e.target.value);
                }}
                className="border-border/70 bg-muted/40 hover:bg-muted/70 text-foreground h-8 max-w-[170px] cursor-pointer appearance-none truncate rounded-lg border pr-7 pl-2.5 text-xs font-medium transition-colors outline-none sm:max-w-[220px]"
              >
                {data?.guilds.length ? (
                  data.guilds.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} {g.connected ? "●" : "○"}
                    </option>
                  ))
                ) : (
                  <option value="">No servers</option>
                )}
              </select>
              <ChevronDownIcon
                className="text-muted-foreground pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>

            <span
              role="separator"
              aria-orientation="vertical"
              className="bg-border/70 mx-0.5 hidden h-4 w-px sm:inline-block"
            />

            <TooltipIconButton
              tooltip="Refresh dashboard"
              side="bottom"
              className="size-8 rounded-lg"
              aria-label="Refresh dashboard"
              onClick={() => void fetchDashboard(selectedGuildId)}
            >
              <RefreshCwIcon
                className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </TooltipIconButton>

            <TooltipIconButton
              tooltip={
                resetting
                  ? "Resetting & rescanning..."
                  : "Reset server data & run fresh scan"
              }
              side="bottom"
              className="size-8 rounded-lg"
              aria-label="Reset server data and rescan"
              aria-disabled={!selectedGuildId || resetting || runningNow}
              onClick={() => {
                if (!selectedGuildId || resetting || runningNow) return;
                void handleResetAndRescan();
              }}
            >
              {resetting ? (
                <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcwIcon className="size-4" aria-hidden="true" />
              )}
            </TooltipIconButton>

            {activeConfig && (
              <TooltipIconButton
                tooltip="Scheduler & model settings"
                side="bottom"
                aria-pressed={schedulerOpen}
                aria-label="Toggle scheduler and model settings"
                className={`size-8 rounded-lg ${
                  schedulerOpen ? "bg-muted text-foreground" : ""
                }`}
                onClick={() => setSchedulerOpen((v) => !v)}
              >
                <SlidersHorizontalIcon className="size-4" aria-hidden="true" />
              </TooltipIconButton>
            )}

            <ThemeToggle />

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    disabled={!selectedGuildId || runningNow || resetting}
                    className="ml-0.5 h-8 gap-1.5 rounded-lg px-3 text-xs font-medium shadow-xs"
                    onClick={() => void handleRunNow()}
                  >
                    {runningNow ? (
                      <Loader2Icon
                        className="size-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <PlayIcon className="size-3.5 fill-current" aria-hidden="true" />
                    )}
                    <span className="hidden sm:inline">
                      {runningNow ? "Scanning…" : "Run Scan"}
                    </span>
                  </Button>
                }
              />
              <TooltipContent side="bottom">
                Run incremental intelligence scan now
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6">
        {/* Live Status & Alerts */}
        <div role="status" aria-live="polite" className="sr-only">
          {statusMsg || errorMsg || ""}
        </div>

        {(errorMsg || statusMsg) && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-xs ${
              errorMsg
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            <span>{errorMsg ?? statusMsg}</span>
            <TooltipIconButton
              tooltip="Dismiss"
              side="left"
              className="size-6 rounded-md"
              aria-label="Dismiss notification"
              onClick={() => {
                setErrorMsg(null);
                setStatusMsg(null);
              }}
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </TooltipIconButton>
          </div>
        )}

        {/* Compact Status Strip + Collapsible Scheduler Drawer */}
        {activeConfig && (
          <section className="border-border/60 bg-card/60 rounded-2xl border backdrop-blur-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <TooltipIconButton
                  tooltip={
                    activeConfig.enabled
                      ? "Pause auto-scan"
                      : "Enable auto-scan"
                  }
                  side="bottom"
                  aria-pressed={activeConfig.enabled}
                  aria-label={
                    activeConfig.enabled ? "Pause auto-scan" : "Enable auto-scan"
                  }
                  disabled={savingConfig}
                  className={`size-7 rounded-full border ${
                    activeConfig.enabled
                      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
                      : "border-border bg-muted/40 text-muted-foreground"
                  }`}
                  onClick={() =>
                    void saveConfig({ enabled: !activeConfig.enabled })
                  }
                >
                  {activeConfig.enabled ? (
                    <PauseIcon className="size-3" aria-hidden="true" />
                  ) : (
                    <PlayIcon className="size-3" aria-hidden="true" />
                  )}
                </TooltipIconButton>

                <div className="flex items-center gap-1.5">
                  <ClockIcon
                    className="text-muted-foreground size-3.5"
                    aria-hidden="true"
                  />
                  <span className="text-muted-foreground">Next scan</span>
                  <span className="text-foreground font-mono text-[11px] font-medium tabular-nums">
                    {formatCountdown(activeConfig.nextRunAt, nowMs)}
                  </span>
                </div>

                <span className="bg-border/70 hidden h-3.5 w-px sm:inline-block" />

                <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                  <span>
                    <strong className="text-foreground font-medium">
                      {activeConfig.totalMessagesScanned.toLocaleString()}
                    </strong>{" "}
                    msgs
                  </span>
                  <span>
                    <strong className="text-foreground font-medium">
                      {activeConfig.totalReportsGenerated}
                    </strong>{" "}
                    reports
                  </span>
                  <span>
                    <strong className="text-foreground font-medium">
                      {Object.keys(activeConfig.channelCursors).length}
                    </strong>{" "}
                    channels
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-muted-foreground hidden font-mono text-[11px] md:inline">
                  {activeConfig.model || "gemini-3.5-flash-lite"}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-expanded={schedulerOpen}
                  className="text-muted-foreground hover:text-foreground gap-1 rounded-lg text-[11px]"
                  onClick={() => setSchedulerOpen((v) => !v)}
                >
                  <span>{schedulerOpen ? "Hide config" : "Configure"}</span>
                  <ChevronDownIcon
                    className={`size-3 transition-transform duration-200 ${
                      schedulerOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </Button>
              </div>
            </div>

            {schedulerOpen && (
              <div className="border-border/60 grid grid-cols-1 gap-4 border-t p-4 lg:grid-cols-12">
                <div className="flex flex-col gap-2 lg:col-span-6">
                  <span className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
                    Scan Interval
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {INTERVAL_PRESETS.map((p) => (
                      <Button
                        key={p.minutes}
                        type="button"
                        size="xs"
                        variant={
                          activeConfig.intervalMinutes === p.minutes
                            ? "default"
                            : "outline"
                        }
                        className="h-7 rounded-lg px-2.5 text-[11px]"
                        onClick={() => {
                          setCustomMinutes(String(p.minutes));
                          void saveConfig({ intervalMinutes: p.minutes });
                        }}
                      >
                        {p.label}
                      </Button>
                    ))}
                    <div className="ml-1 flex items-center gap-1">
                      <input
                        type="number"
                        aria-label="Custom scan interval in minutes"
                        min={1}
                        max={10080}
                        value={customMinutes}
                        onChange={(e) => setCustomMinutes(e.target.value)}
                        className="border-input bg-background h-7 w-16 rounded-lg border px-2 text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                        placeholder="Min"
                      />
                      <TooltipIconButton
                        tooltip="Apply custom interval (minutes)"
                        side="top"
                        className="border-border bg-secondary/70 size-7 rounded-lg border"
                        aria-label="Apply custom interval"
                        onClick={() => {
                          const m = Number(customMinutes);
                          if (Number.isFinite(m) && m >= 1) {
                            void saveConfig({ intervalMinutes: m });
                          }
                        }}
                      >
                        <CheckIcon className="size-3.5" aria-hidden="true" />
                      </TooltipIconButton>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2 lg:col-span-6">
                  <span className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
                    Research Model
                  </span>
                  <DoodleModelSelector
                    value={activeConfig.model || "gemini-3.5-flash-lite"}
                    onValueChange={(next) => void saveConfig({ model: next })}
                    excludeLive
                    includeColabAuto
                    triggerVariant="outline"
                    triggerClassName="h-8 w-full justify-start rounded-lg text-xs"
                  />
                  <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span>
                      {activeConfig.lastRunAt
                        ? `Last scan: ${new Date(activeConfig.lastRunAt).toLocaleString()} (${activeConfig.lastStatus})`
                        : "Never scanned yet"}
                    </span>
                    {activeConfig.lastError && (
                      <span className="text-destructive">
                        Error: {activeConfig.lastError}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Sleek Segmented Pill Navigation */}
        <nav
          aria-label="Report sections"
          className="bg-muted/45 border-border/50 flex items-center gap-1 overflow-x-auto rounded-xl border p-1"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <Tooltip key={t.id}>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                        active
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                      }`}
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.label}</span>
                    </button>
                  }
                />
                <TooltipContent side="bottom">{t.fullLabel}</TooltipContent>
              </Tooltip>
            );
          })}
        </nav>

        {/* Empty State */}
        {!store ? (
          <div className="border-border/60 bg-card/60 flex flex-col items-center justify-center gap-2 rounded-2xl border p-12 text-center">
            <SparklesIcon
              className="text-muted-foreground/60 size-6"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">No Discord server selected</p>
            <p className="text-muted-foreground max-w-md text-xs">
              Connect your Discord Bot in Doodle&apos;s MCP Settings and invite
              it to a server to start generating Social Intelligence reports.
            </p>
          </div>
        ) : (
          <>
            {/* 0. NEURAL MAP */}
            {activeTab === "neural-map" && (
              <NeuralNetworkMap
                key={store.guildId}
                store={store}
                surveyData={data?.surveyData}
                totalMessagesScanned={activeConfig?.totalMessagesScanned}
                totalReportsGenerated={activeConfig?.totalReportsGenerated}
              />
            )}

            {/* 1. GROUP OVERVIEW */}
            {activeTab === "overview" && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {[
                    {
                      label: "Messages Analyzed",
                      value: store.groupOverview.totalMessagesAnalyzed.toLocaleString(),
                      icon: MessageSquareTextIcon,
                    },
                    {
                      label: "Profiled Members",
                      value: membersList.length,
                      icon: UsersIcon,
                    },
                    {
                      label: "Participation",
                      value: store.groupOverview.participationTrend || "stable",
                      icon: TrendingUpIcon,
                      capitalize: true,
                    },
                    {
                      label: "Reports",
                      value: store.reports.length,
                      icon: FileTextIcon,
                    },
                  ].map((kpi) => {
                    const KpiIcon = kpi.icon;
                    return (
                      <div
                        key={kpi.label}
                        className="border-border/60 bg-card/60 rounded-2xl border p-4"
                      >
                        <div className="text-muted-foreground flex items-center justify-between text-[11px] font-medium">
                          <span>{kpi.label}</span>
                          <KpiIcon className="size-3.5 opacity-60" aria-hidden="true" />
                        </div>
                        <div
                          className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${
                            kpi.capitalize ? "capitalize" : ""
                          }`}
                        >
                          {kpi.value}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                    <h2 className="mb-2.5 text-sm font-semibold tracking-tight">
                      Group Social Portrait
                    </h2>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      {store.groupOverview.summary}
                    </p>
                    {store.groupOverview.groupDynamicsSummary && (
                      <div className="border-border/50 mt-4 border-t pt-3.5">
                        <div className="mb-1 text-xs font-medium">
                          Group Dynamics
                        </div>
                        <p className="text-muted-foreground text-xs leading-relaxed">
                          {store.groupOverview.groupDynamicsSummary}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                    <h2 className="mb-2.5 text-sm font-semibold tracking-tight">
                      Dominant Topics
                    </h2>
                    {store.groupOverview.dominantTopics.length === 0 ? (
                      <p className="text-muted-foreground text-xs">
                        Run a scan to extract recurring topics.
                      </p>
                    ) : (
                      <div className="divide-border/50 flex flex-col divide-y">
                        {store.groupOverview.dominantTopics.map((tp, idx) => (
                          <div
                            key={`${tp.topic}-${idx}`}
                            className="flex items-center justify-between gap-2 py-2.5 text-xs first:pt-0 last:pb-0"
                          >
                            <span className="font-medium">{tp.topic}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground text-[11px]">
                                {tp.sentiment}
                              </span>
                              <span className="border-border/70 bg-muted/40 rounded-md border px-1.5 py-0.5 text-[10px] font-medium">
                                {tp.trend}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                    <h3 className="mb-2.5 text-xs font-semibold tracking-tight">
                      Subcommunities
                    </h3>
                    {store.groupOverview.subcommunities.length === 0 ? (
                      <p className="text-muted-foreground text-xs">
                        None detected yet.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {store.groupOverview.subcommunities.map((sc, i) => (
                          <div
                            key={i}
                            className="border-border/50 bg-muted/30 rounded-xl border p-3"
                          >
                            <div className="text-xs font-medium">{sc.name}</div>
                            <div className="text-muted-foreground mt-1 text-[11px]">
                              {sc.members.join(", ")}
                            </div>
                            <div className="text-muted-foreground/80 mt-0.5 text-[11px]">
                              {sc.sharedInterests.join(" · ")}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                    <h3 className="mb-2.5 text-xs font-semibold tracking-tight">
                      Collaboration Patterns
                    </h3>
                    <ul className="text-muted-foreground list-disc space-y-1.5 pl-4 text-xs leading-relaxed">
                      {store.groupOverview.collaborationPatterns.length ? (
                        store.groupOverview.collaborationPatterns.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))
                      ) : (
                        <li>No collaboration patterns logged yet.</li>
                      )}
                    </ul>
                  </div>

                  <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                    <h3 className="mb-2.5 text-xs font-semibold tracking-tight">
                      Recurring Misunderstandings
                    </h3>
                    <ul className="text-muted-foreground list-disc space-y-1.5 pl-4 text-xs leading-relaxed">
                      {store.groupOverview.recurringMisunderstandings.length ? (
                        store.groupOverview.recurringMisunderstandings.map(
                          (m, i) => <li key={i}>{m}</li>,
                        )
                      ) : (
                        <li>None observed yet.</li>
                      )}
                    </ul>
                  </div>
                </div>

                {/* Collapsible Source Inspector */}
                <div className="border-border/60 bg-card/60 rounded-2xl border">
                  <button
                    type="button"
                    aria-expanded={sourcesOpen}
                    onClick={() => setSourcesOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-5 py-3 text-left text-xs font-medium"
                  >
                    <span className="text-muted-foreground">
                      Raw Sources (Memory .md &amp; Survey JSON)
                    </span>
                    <ChevronDownIcon
                      className={`text-muted-foreground size-4 transition-transform duration-200 ${
                        sourcesOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {sourcesOpen && (
                    <div className="border-border/60 grid grid-cols-1 gap-4 border-t p-4 lg:grid-cols-2">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-xs font-semibold">
                            Server Memory (.md)
                          </span>
                          <TooltipIconButton
                            tooltip="Copy memory markdown"
                            side="left"
                            className="size-7 rounded-md"
                            aria-label="Copy memory markdown"
                            onClick={() =>
                              void copyText("memory", data?.memoryMd || "")
                            }
                          >
                            {copiedKey === "memory" ? (
                              <CheckIcon className="size-3.5 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <CopyIcon className="size-3.5" aria-hidden="true" />
                            )}
                          </TooltipIconButton>
                        </div>
                        <pre className="bg-muted/40 max-h-56 overflow-auto rounded-xl p-3 font-mono text-[11px] whitespace-pre-wrap">
                          {data?.memoryMd || "(Empty)"}
                        </pre>
                      </div>
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-xs font-semibold">
                            Survey Intelligence JSON
                          </span>
                          <TooltipIconButton
                            tooltip="Copy survey JSON"
                            side="left"
                            className="size-7 rounded-md"
                            aria-label="Copy survey JSON"
                            onClick={() =>
                              void copyText(
                                "survey",
                                JSON.stringify(data?.surveyData ?? {}, null, 2),
                              )
                            }
                          >
                            {copiedKey === "survey" ? (
                              <CheckIcon className="size-3.5 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <CopyIcon className="size-3.5" aria-hidden="true" />
                            )}
                          </TooltipIconButton>
                        </div>
                        <pre className="bg-muted/40 max-h-56 overflow-auto rounded-xl p-3 font-mono text-[11px] whitespace-pre-wrap">
                          {JSON.stringify(data?.surveyData ?? {}, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 2. BEHAVIOUR LAB */}
            {activeTab === "behaviour" && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {membersList.length === 0 ? (
                  <div className="border-border/60 bg-card/60 col-span-full rounded-2xl border p-10 text-center text-xs">
                    No behavioural profiles yet. Run a scan to analyze member
                    communication styles and social roles.
                  </div>
                ) : (
                  membersList.map((m) => (
                    <div
                      key={m.userId}
                      className="border-border/60 bg-card/60 flex flex-col gap-3.5 rounded-2xl border p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="bg-muted text-foreground flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                            {getInitials(m.displayName || m.username)}
                          </div>
                          <div>
                            <div className="text-sm font-semibold">
                              {m.displayName}
                            </div>
                            <div className="text-muted-foreground text-[11px] tabular-nums">
                              @{m.username} · {m.messageCount} msgs ·{" "}
                              {m.participationTrend}
                            </div>
                          </div>
                        </div>
                        {m.optedOut && (
                          <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            Opted Out
                          </span>
                        )}
                      </div>

                      {(m.communicationStyles.length > 0 ||
                        m.socialRoles.length > 0) && (
                        <div className="flex flex-wrap gap-1.5">
                          {m.communicationStyles.map((s) => (
                            <span
                              key={s}
                              className="bg-primary/10 text-primary rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                            >
                              {s}
                            </span>
                          ))}
                          {m.socialRoles.map((r) => (
                            <span
                              key={r}
                              className="border-border/70 bg-muted/40 text-muted-foreground rounded-full border px-2.5 py-0.5 text-[11px]"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                        <div className="border-border/50 bg-muted/30 rounded-xl border p-3">
                          <div className="mb-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            Consistent Patterns
                          </div>
                          <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-[11px]">
                            {m.temporaryVsConsistent.consistentPatterns.length ? (
                              m.temporaryVsConsistent.consistentPatterns.map(
                                (p, i) => <li key={i}>{p}</li>,
                              )
                            ) : (
                              <li>Insufficient long-term data</li>
                            )}
                          </ul>
                        </div>
                        <div className="border-border/50 bg-muted/30 rounded-xl border p-3">
                          <div className="mb-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            Temporary Behaviours
                          </div>
                          <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-[11px]">
                            {m.temporaryVsConsistent.temporaryBehaviors.length ? (
                              m.temporaryVsConsistent.temporaryBehaviors.map(
                                (p, i) => <li key={i}>{p}</li>,
                              )
                            ) : (
                              <li>None flagged</li>
                            )}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* 3. RELATIONSHIP MAP */}
            {activeTab === "relationships" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="border-border/60 bg-card/60 rounded-2xl border p-5 lg:col-span-7">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold tracking-tight">
                      Member Interaction Network
                    </h2>
                    {selectedNodeId && (
                      <TooltipIconButton
                        tooltip="Clear node selection"
                        side="left"
                        className="size-7 rounded-lg"
                        aria-label="Clear node selection"
                        onClick={() => setSelectedNodeId(null)}
                      >
                        <XIcon className="size-3.5" aria-hidden="true" />
                      </TooltipIconButton>
                    )}
                  </div>
                  {graphLayout.nodes.length === 0 ? (
                    <p className="text-muted-foreground py-16 text-center text-xs">
                      No interaction network mapped yet.
                    </p>
                  ) : (
                    <svg
                      viewBox="0 0 520 380"
                      className="bg-muted/20 w-full rounded-xl"
                    >
                      {store.relationshipEdges.map((edge, idx) => {
                        const s =
                          graphLayout.posMap.get(edge.sourceId) ??
                          graphLayout.posMap.get(edge.sourceName.toLowerCase());
                        const t =
                          graphLayout.posMap.get(edge.targetId) ??
                          graphLayout.posMap.get(edge.targetName.toLowerCase());
                        if (!s || !t) return null;
                        const highlighted =
                          selectedNodeId === edge.sourceId ||
                          selectedNodeId === edge.targetId;
                        return (
                          <line
                            key={idx}
                            x1={s.x}
                            y1={s.y}
                            x2={t.x}
                            y2={t.y}
                            stroke="currentColor"
                            className={
                              highlighted
                                ? "text-primary opacity-90"
                                : "text-muted-foreground opacity-25"
                            }
                            strokeWidth={Math.min(4.5, Math.max(1, edge.weight))}
                          />
                        );
                      })}
                      {graphLayout.nodes.map((m) => {
                        const pos = graphLayout.posMap.get(m.userId);
                        if (!pos) return null;
                        const isSelected = selectedNodeId === m.userId;
                        return (
                          <g
                            key={m.userId}
                            className="cursor-pointer"
                            onClick={() =>
                              setSelectedNodeId(isSelected ? null : m.userId)
                            }
                          >
                            <circle
                              cx={pos.x}
                              cy={pos.y}
                              r={isSelected ? 21 : 16}
                              className={
                                isSelected
                                  ? "fill-primary stroke-background"
                                  : "fill-secondary stroke-border"
                              }
                              strokeWidth={2}
                            />
                            <text
                              x={pos.x}
                              y={pos.y + 29}
                              textAnchor="middle"
                              className="fill-foreground text-[10px] font-medium"
                            >
                              {pos.name.slice(0, 14)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}
                </div>

                <div className="border-border/60 bg-card/60 rounded-2xl border p-5 lg:col-span-5">
                  <h2 className="mb-3 text-sm font-semibold tracking-tight">
                    Interaction Partnerships
                  </h2>
                  <div className="divide-border/50 flex max-h-96 flex-col divide-y overflow-auto pr-1">
                    {store.relationshipEdges
                      .filter(
                        (e) =>
                          !selectedNodeId ||
                          e.sourceId === selectedNodeId ||
                          e.targetId === selectedNodeId,
                      )
                      .map((e, i) => (
                        <div key={i} className="py-2.5 text-xs first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between font-medium">
                            <span>
                              {e.sourceName} ↔ {e.targetName}
                            </span>
                            <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                              {e.weight}
                            </span>
                          </div>
                          <div className="text-muted-foreground mt-1 text-[11px]">
                            {e.dynamic}
                          </div>
                          {e.topics.length > 0 && (
                            <div className="text-muted-foreground/75 mt-1 text-[10px]">
                              {e.topics.join(" · ")}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {/* 4. PATTERN TRACKER */}
            {activeTab === "patterns" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                  <h2 className="mb-4 text-sm font-semibold tracking-tight">
                    Member Participation Volume
                  </h2>
                  <div className="flex flex-col gap-3">
                    {membersList.map((m) => {
                      const maxMsgs = Math.max(
                        1,
                        ...membersList.map((x) => x.messageCount),
                      );
                      const pct = Math.round((m.messageCount / maxMsgs) * 100);
                      return (
                        <div key={m.userId} className="flex flex-col gap-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium">{m.displayName}</span>
                            <span className="text-muted-foreground tabular-nums">
                              {m.messageCount} msgs · {m.participationTrend}
                            </span>
                          </div>
                          <div className="bg-muted/70 h-1.5 w-full overflow-hidden rounded-full">
                            <div
                              className="bg-primary h-full rounded-full transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                  <h2 className="mb-4 text-sm font-semibold tracking-tight">
                    Topic Frequency &amp; Momentum
                  </h2>
                  <div className="flex flex-col gap-3">
                    {store.groupOverview.dominantTopics.map((tp, i) => {
                      const maxFreq = Math.max(
                        1,
                        ...store.groupOverview.dominantTopics.map(
                          (x) => x.frequency || 1,
                        ),
                      );
                      const pct = Math.round(
                        ((tp.frequency || 1) / maxFreq) * 100,
                      );
                      return (
                        <div key={i} className="flex flex-col gap-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium">{tp.topic}</span>
                            <span className="text-muted-foreground">
                              {tp.sentiment} · {tp.trend}
                            </span>
                          </div>
                          <div className="bg-muted/70 h-1.5 w-full overflow-hidden rounded-full">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 5. CONVERSATION LAB */}
            {activeTab === "conversations" && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {[
                  {
                    title: "Ongoing Discussions",
                    items: activeReport?.conversationIntelligence.ongoingDiscussions,
                    empty: "No ongoing discussions captured yet.",
                  },
                  {
                    title: "Inside Jokes & References",
                    items:
                      activeReport?.conversationIntelligence
                        .insideJokesAndReferences,
                    empty: "None identified yet.",
                  },
                  {
                    title: "Repeated Questions & Themes",
                    items: activeReport?.conversationIntelligence.repeatedQuestions,
                    empty: "None identified yet.",
                  },
                  {
                    title: "Conversational Misunderstandings",
                    items: activeReport?.conversationIntelligence.misunderstandings,
                    empty: "None observed.",
                  },
                ].map((section) => (
                  <div
                    key={section.title}
                    className="border-border/60 bg-card/60 rounded-2xl border p-5"
                  >
                    <h3 className="mb-3 text-sm font-semibold tracking-tight">
                      {section.title}
                    </h3>
                    <ul className="text-muted-foreground list-disc space-y-1.5 pl-4 text-xs leading-relaxed">
                      {section.items?.length ? (
                        section.items.map((d, i) => <li key={i}>{d}</li>)
                      ) : (
                        <li>{section.empty}</li>
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {/* 6. RESEARCH REPORTS */}
            {activeTab === "reports" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="border-border/60 bg-card/60 flex flex-col gap-2 rounded-2xl border p-3.5 lg:col-span-4">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-semibold tracking-tight">
                      Reports
                    </h2>
                    <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                      {store.reports.length}
                    </span>
                  </div>
                  {store.reports.length === 0 ? (
                    <p className="text-muted-foreground px-1 py-6 text-center text-xs">
                      No reports yet. Click <strong>Run Scan</strong> above.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {store.reports.map((rep) => {
                        const isSelected = activeReport?.id === rep.id;
                        return (
                          <div
                            key={rep.id}
                            onClick={() => setSelectedReportId(rep.id)}
                            className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                              isSelected
                                ? "border-primary/40 bg-primary/5"
                                : "border-transparent hover:bg-muted/50"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium">
                                {new Date(rep.createdAt).toLocaleString()}
                              </div>
                              <div className="text-muted-foreground mt-0.5 truncate text-[11px] tabular-nums">
                                +{rep.newMessagesCount} msgs ·{" "}
                                {rep.insights.length} insights
                              </div>
                            </div>
                            <TooltipIconButton
                              tooltip="Delete report"
                              side="left"
                              className="size-7 shrink-0 rounded-lg opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                              aria-label="Delete report"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteReport(rep.id);
                              }}
                            >
                              <Trash2Icon className="size-3.5" aria-hidden="true" />
                            </TooltipIconButton>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-4 lg:col-span-8">
                  {activeReport ? (
                    <>
                      <div className="border-border/60 bg-card/60 rounded-2xl border p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h2 className="text-sm font-semibold tracking-tight">
                              Executive Summary
                            </h2>
                            <span className="text-muted-foreground text-[11px] tabular-nums">
                              {activeReport.modelUsed} ·{" "}
                              {activeReport.newMessagesCount} new messages
                            </span>
                          </div>
                          <TooltipIconButton
                            tooltip="Copy executive summary"
                            side="left"
                            className="size-8 rounded-lg"
                            aria-label="Copy executive summary"
                            onClick={() =>
                              void copyText(
                                `rep-${activeReport.id}`,
                                activeReport.executiveSummary,
                              )
                            }
                          >
                            {copiedKey === `rep-${activeReport.id}` ? (
                              <CheckIcon className="size-3.5 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <CopyIcon className="size-3.5" aria-hidden="true" />
                            )}
                          </TooltipIconButton>
                        </div>
                        <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
                          {activeReport.executiveSummary}
                        </p>
                        {activeReport.limitations && (
                          <p className="border-border/50 text-muted-foreground mt-3 border-t pt-3 text-[11px]">
                            <strong className="text-foreground/80">
                              Limitations:
                            </strong>{" "}
                            {activeReport.limitations}
                          </p>
                        )}
                      </div>

                      {activeReport.insights.map((ins, idx) => (
                        <div
                          key={idx}
                          className="border-border/60 bg-card/60 flex flex-col gap-3 rounded-2xl border p-5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <SparklesIcon
                                className="text-primary size-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-sm font-semibold tracking-tight">
                                {ins.title}
                              </span>
                              <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px] font-medium">
                                {ins.targetMember}
                              </span>
                            </div>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${confidenceBadgeClass(ins.confidence)}`}
                            >
                              {ins.confidence}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 leading-relaxed">
                            <div>
                              <span className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                                Observation
                              </span>
                              <p className="mt-0.5">{ins.observation}</p>
                            </div>
                            <div>
                              <span className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                                Pattern
                              </span>
                              <p className="text-muted-foreground mt-0.5">
                                {ins.pattern}
                              </p>
                            </div>
                            <div>
                              <span className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                                Evidence
                              </span>
                              <ul className="text-muted-foreground mt-0.5 list-disc space-y-0.5 pl-4">
                                {ins.evidence.map((ev, i) => (
                                  <li key={i}>{ev}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                              <div className="bg-muted/30 rounded-xl p-3">
                                <span className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                                  Interpretation
                                </span>
                                <p className="text-muted-foreground mt-0.5">
                                  {ins.possibleInterpretation}
                                </p>
                              </div>
                              <div className="bg-muted/30 rounded-xl p-3">
                                <span className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                                  Historical Comparison
                                </span>
                                <p className="text-muted-foreground mt-0.5">
                                  {ins.historicalComparison}
                                </p>
                              </div>
                            </div>
                            {ins.alternativeExplanations.length > 0 && (
                              <div>
                                <span className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                                  Alternative Explanations
                                </span>
                                <ul className="text-muted-foreground mt-0.5 list-disc space-y-0.5 pl-4">
                                  {ins.alternativeExplanations.map((alt, i) => (
                                    <li key={i}>{alt}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {ins.limitations && (
                              <p className="text-muted-foreground text-[11px]">
                                <strong>Limitations:</strong> {ins.limitations}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </>
                  ) : (
                    <div className="border-border/60 bg-card/60 rounded-2xl border p-10 text-center text-xs">
                      Select or generate a report to inspect structured
                      behavioural insights.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 7. MEMBER PROFILES */}
            {activeTab === "members" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="border-border/60 bg-card/60 flex flex-col gap-2 rounded-2xl border p-3.5 lg:col-span-4">
                  <div className="relative">
                    <SearchIcon
                      className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Filter members"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder={`Filter ${membersList.length} members…`}
                      className="border-border/70 bg-background h-8 w-full rounded-lg border pr-3 pl-8 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    />
                  </div>
                  <div className="flex max-h-[520px] flex-col gap-1 overflow-auto">
                    {filteredMembers.map((m) => (
                      <button
                        key={m.userId}
                        type="button"
                        onClick={() => setSelectedMemberId(m.userId)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          activeMember?.userId === m.userId
                            ? "border-primary/40 bg-primary/5"
                            : "border-transparent hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="bg-muted text-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold">
                            {getInitials(m.displayName || m.username)}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {m.displayName}
                            </div>
                            <div className="text-muted-foreground truncate text-[11px]">
                              {m.communicationStyles.slice(0, 2).join(", ") ||
                                "Analyzing"}
                            </div>
                          </div>
                        </div>
                        <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                          {m.messageCount}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-8">
                  {activeMember ? (
                    <div className="border-border/60 bg-card/60 flex flex-col gap-5 rounded-2xl border p-5">
                      <div className="border-border/50 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                        <div className="flex items-center gap-3">
                          <div className="bg-muted text-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
                            {getInitials(
                              activeMember.displayName || activeMember.username,
                            )}
                          </div>
                          <div>
                            <h2 className="text-base font-semibold tracking-tight">
                              {activeMember.displayName}
                            </h2>
                            <p className="text-muted-foreground text-xs">
                              @{activeMember.username} ·{" "}
                              {activeMember.socialRoles.join(", ") || "Pending"}
                            </p>
                          </div>
                        </div>
                        <div
                          role="toolbar"
                          aria-label="Member profile actions"
                          className="flex items-center gap-1.5"
                        >
                          <TooltipIconButton
                            tooltip={
                              activeMember.optedOut
                                ? "Re-enable profiling for this member"
                                : "Opt out member from profiling"
                            }
                            side="bottom"
                            aria-pressed={activeMember.optedOut}
                            aria-label={
                              activeMember.optedOut
                                ? "Re-enable profiling"
                                : "Opt out member"
                            }
                            className={`size-8 rounded-lg border ${
                              activeMember.optedOut
                                ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                : "border-border/70"
                            }`}
                            onClick={() =>
                              void handleMemberAction(
                                "toggle-opt-out",
                                activeMember.userId,
                              )
                            }
                          >
                            <ShieldCheckIcon className="size-4" aria-hidden="true" />
                          </TooltipIconButton>

                          <TooltipIconButton
                            tooltip="Delete member profile"
                            side="bottom"
                            aria-label="Delete member profile"
                            className="border-border/70 text-destructive hover:bg-destructive/10 size-8 rounded-lg border"
                            onClick={() =>
                              void handleMemberAction(
                                "delete-member",
                                activeMember.userId,
                              )
                            }
                          >
                            <Trash2Icon className="size-4" aria-hidden="true" />
                          </TooltipIconButton>
                        </div>
                      </div>

                      <div>
                        <h3 className="mb-2.5 text-xs font-semibold tracking-tight">
                          Psychological &amp; Social Indicators
                        </h3>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {Object.entries(
                            activeMember.psychologicalIndicators,
                          ).map(([key, val]) => (
                            <div
                              key={key}
                              className="border-border/50 bg-muted/30 rounded-xl border p-3 text-xs"
                            >
                              <div className="text-muted-foreground text-[10px] font-medium tracking-wider uppercase">
                                {key.replace(/([A-Z])/g, " $1").trim()}
                              </div>
                              <div className="mt-1 leading-relaxed">{val}</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <h3 className="mb-2 text-xs font-semibold tracking-tight">
                          Researcher Notes
                        </h3>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            aria-label="Researcher notes for member"
                            value={
                              memberNoteDrafts[activeMember.userId] ??
                              activeMember.userNotes ??
                              ""
                            }
                            onChange={(e) =>
                              setMemberNoteDrafts((prev) => ({
                                ...prev,
                                [activeMember.userId]: e.target.value,
                              }))
                            }
                            placeholder="Add context correction or feedback…"
                            className="border-border/70 bg-background h-8 flex-1 rounded-lg border px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                          />
                          <TooltipIconButton
                            tooltip="Save researcher note"
                            side="top"
                            aria-label="Save researcher note"
                            className="bg-primary text-primary-foreground hover:bg-primary/90 size-8 rounded-lg"
                            onClick={() =>
                              void handleMemberAction(
                                "update-member",
                                activeMember.userId,
                                {
                                  userNotes:
                                    memberNoteDrafts[activeMember.userId] ??
                                    activeMember.userNotes ??
                                    "",
                                },
                              )
                            }
                          >
                            <CheckIcon className="size-4" aria-hidden="true" />
                          </TooltipIconButton>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="border-border/60 bg-card/60 rounded-2xl border p-10 text-center text-xs">
                      Select a member to view their profile.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 8. BEHAVIOURAL TIMELINE */}
            {activeTab === "timeline" && (
              <div className="border-border/60 bg-card/60 flex flex-col gap-4 rounded-2xl border p-5">
                <h2 className="text-sm font-semibold tracking-tight">
                  Behavioural Timeline
                </h2>
                {store.timeline.length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    Timeline entries will appear as periodic reports run.
                  </p>
                ) : (
                  <div className="border-border/70 ml-2 flex flex-col gap-5 border-l pl-5">
                    {store.timeline.map((tl) => (
                      <div key={tl.id} className="relative">
                        <div className="bg-primary ring-background absolute top-1.5 -left-[25px] size-2 rounded-full ring-4" />
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold">
                            {tl.periodLabel} — {tl.title}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${confidenceBadgeClass(tl.confidence)}`}
                          >
                            {tl.confidence}
                          </span>
                        </div>
                        <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                          {tl.summary}
                        </p>
                        {tl.detectedChanges.length > 0 && (
                          <ul className="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-4 text-[11px]">
                            {tl.detectedChanges.map((c, i) => (
                              <li key={i}>{c}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 9. AI RESEARCH LOG */}
            {activeTab === "research-log" && (
              <div className="flex flex-col gap-3">
                <div className="bg-muted/45 border-border/50 inline-flex w-fit flex-wrap items-center gap-1 rounded-xl border p-1">
                  {["all", "hypothesis", "discovery", "revision", "contradiction"].map(
                    (f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setLogFilter(f)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-all ${
                          logFilter === f
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {f}
                      </button>
                    ),
                  )}
                </div>

                <div className="flex flex-col gap-2.5">
                  {store.researchLog
                    .filter((r) => logFilter === "all" || r.type === logFilter)
                    .map((r) => (
                      <div
                        key={r.id}
                        className="border-border/60 bg-card/60 rounded-2xl border p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold tracking-wider uppercase">
                              {r.type}
                            </span>
                            <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px]">
                              {r.status}
                            </span>
                          </div>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${confidenceBadgeClass(r.confidence)}`}
                          >
                            {r.confidence}
                          </span>
                        </div>
                        <p className="mt-2 font-medium leading-relaxed">
                          {r.statement}
                        </p>
                        {r.evidence.length > 0 && (
                          <ul className="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-4 text-[11px]">
                            {r.evidence.map((ev, i) => (
                              <li key={i}>{ev}</li>
                            ))}
                          </ul>
                        )}
                        {r.limitations && (
                          <div className="text-muted-foreground mt-1.5 text-[11px]">
                            Limitations: {r.limitations}
                          </div>
                        )}
                      </div>
                    ))}
                  {store.researchLog.length === 0 && (
                    <div className="border-border/60 bg-card/60 rounded-2xl border p-10 text-center text-xs">
                      No research log entries yet.
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
