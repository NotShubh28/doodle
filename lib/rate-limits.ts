export type RateLimitProvider = "google" | "openai";
export type GoogleUsageTier = "free" | "tier1" | "tier2" | "tier3";

export interface ModelQuotaConfig {
  id: string;
  name: string;
  provider: RateLimitProvider;
  providerLabel: string;
  rpm: number;
  tpm: number;
  rpd?: number;
}

type TierQuota = { rpm: number; tpm: number; rpd?: number };

const GOOGLE_TIER_QUOTAS: Record<string, Record<GoogleUsageTier, TierQuota>> = {
  "gemini-4-hydrogen": {
    free: { rpm: 15, tpm: 250_000, rpd: 1_500 },
    tier1: { rpm: 1_000, tpm: 1_000_000, rpd: 10_000 },
    tier2: { rpm: 2_000, tpm: 3_000_000, rpd: 50_000 },
    tier3: { rpm: 4_000, tpm: 10_000_000, rpd: 100_000 },
  },
  "gemini-4-neon": {
    free: { rpm: 10, tpm: 250_000, rpd: 500 },
    tier1: { rpm: 300, tpm: 1_000_000, rpd: 10_000 },
    tier2: { rpm: 1_000, tpm: 2_000_000, rpd: 50_000 },
    tier3: { rpm: 2_000, tpm: 4_000_000, rpd: 100_000 },
  },
  "gemini-4-carbon": {
    free: { rpm: 5, tpm: 250_000, rpd: 100 },
    tier1: { rpm: 150, tpm: 1_000_000, rpd: 5_000 },
    tier2: { rpm: 500, tpm: 2_000_000, rpd: 20_000 },
    tier3: { rpm: 1_000, tpm: 4_000_000, rpd: 50_000 },
  },
  "gemini-3.5-flash-lite": {
    free: { rpm: 30, tpm: 1_000_000, rpd: 1_500 },
    tier1: { rpm: 4_000, tpm: 4_000_000, rpd: 50_000 },
    tier2: { rpm: 8_000, tpm: 10_000_000, rpd: 100_000 },
    tier3: { rpm: 15_000, tpm: 20_000_000, rpd: 500_000 },
  },
  "gemini-3.1-flash-lite": {
    free: { rpm: 30, tpm: 1_000_000, rpd: 1_500 },
    tier1: { rpm: 4_000, tpm: 4_000_000, rpd: 50_000 },
    tier2: { rpm: 8_000, tpm: 10_000_000, rpd: 100_000 },
    tier3: { rpm: 15_000, tpm: 20_000_000, rpd: 500_000 },
  },
  "gemini-4-live": {
    free: { rpm: 15, tpm: 250_000, rpd: 1_500 },
    tier1: { rpm: 1_000, tpm: 1_000_000, rpd: 10_000 },
    tier2: { rpm: 2_000, tpm: 3_000_000, rpd: 50_000 },
    tier3: { rpm: 4_000, tpm: 10_000_000, rpd: 100_000 },
  },
};

export const MODEL_QUOTAS: Record<string, ModelQuotaConfig> = {
  "gemini-4-hydrogen": {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "google",
    providerLabel: "Google Gemini",
    ...GOOGLE_TIER_QUOTAS["gemini-4-hydrogen"]!.free,
  },
  "gemini-4-neon": {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    provider: "google",
    providerLabel: "Google Gemini",
    ...GOOGLE_TIER_QUOTAS["gemini-4-neon"]!.free,
  },
  "gemini-4-carbon": {
    id: "gemini-4-carbon",
    name: "Gemini 4 Carbon",
    provider: "google",
    providerLabel: "Google Gemini",
    ...GOOGLE_TIER_QUOTAS["gemini-4-carbon"]!.free,
  },
  "gemini-3.5-flash-lite": {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    provider: "google",
    providerLabel: "Google Gemini",
    ...GOOGLE_TIER_QUOTAS["gemini-3.5-flash-lite"]!.free,
  },
  "gemini-3.1-flash-lite": {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash-Lite",
    provider: "google",
    providerLabel: "Google Gemini",
    ...GOOGLE_TIER_QUOTAS["gemini-3.1-flash-lite"]!.free,
  },
  "gemini-4-live": {
    id: "gemini-4-live",
    name: "Gemini 4 Live",
    provider: "google",
    providerLabel: "Google Gemini",
    ...GOOGLE_TIER_QUOTAS["gemini-4-live"]!.free,
  },
  "gpt-6-luna": {
    id: "gpt-6-luna",
    name: "GPT-6 Luna",
    provider: "openai",
    providerLabel: "OpenAI",
    rpm: 500,
    tpm: 30_000,
  },
  "gpt-4o": {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "openai",
    providerLabel: "OpenAI",
    rpm: 500,
    tpm: 30_000,
  },
  "gpt-4o-mini": {
    id: "gpt-4o-mini",
    name: "GPT-4o mini",
    provider: "openai",
    providerLabel: "OpenAI",
    rpm: 500,
    tpm: 200_000,
  },
};

export function getModelQuotaConfig(
  modelId: string,
  tier: GoogleUsageTier = "free",
): ModelQuotaConfig {
  const base = MODEL_QUOTAS[modelId];
  const tierOverride = GOOGLE_TIER_QUOTAS[modelId]?.[tier];
  if (base) {
    return tierOverride ? { ...base, ...tierOverride } : base;
  }
  const isGoogle = modelId.startsWith("gemini-") || modelId.startsWith("gemma-");
  return {
    id: modelId,
    name: modelId,
    provider: isGoogle ? "google" : "openai",
    providerLabel: isGoogle ? "Google Gemini" : "OpenAI",
    rpm: isGoogle ? 15 : 500,
    tpm: isGoogle ? 250_000 : 30_000,
    ...(isGoogle ? { rpd: 1_500 } : {}),
  };
}

export interface ProviderRateLimitHeaders {
  limitRequests?: number;
  remainingRequests?: number;
  resetRequestsMs?: number;
  limitTokens?: number;
  remainingTokens?: number;
  resetTokensMs?: number;
  capturedAt: number;
}

export interface RateLimitEventMetadata {
  provider: RateLimitProvider;
  modelId: string;
  requestsUsed: number;
  tokensUsed: number;
  totalTokens?: number;
  timestamp: number;
  source: "live-headers" | "tracked";
  providerHeaders?: ProviderRateLimitHeaders;
}

export interface RecordedUsageEvent {
  id: string;
  modelId: string;
  requestsUsed: number;
  tokensUsed: number;
  timestamp: number;
}

const EVENTS_STORAGE_KEY = "doodle_rate_limit_events";
const HEADERS_STORAGE_KEY = "doodle_rate_limit_headers";
const TIER_STORAGE_KEY = "doodle_google_usage_tier";
const ONE_MINUTE_MS = 60_000;
const ONE_DAY_MS = 86_400_000;

export function loadGoogleUsageTier(): GoogleUsageTier {
  if (typeof window === "undefined") return "free";
  try {
    const raw = window.localStorage.getItem(TIER_STORAGE_KEY);
    if (raw === "free" || raw === "tier1" || raw === "tier2" || raw === "tier3") {
      return raw;
    }
  } catch {}
  return "free";
}

export function saveGoogleUsageTier(tier: GoogleUsageTier): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TIER_STORAGE_KEY, tier);
  } catch {}
}

/**
 * Parse OpenAI duration strings like "12ms", "1s", "6m0s", "1h2m3s" into ms.
 */
export function parseResetDurationMs(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let totalMs = 0;
  let matched = false;
  const regex = /(\d+(?:\.\d+)?)(ms|s|m|h)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(trimmed)) !== null) {
    matched = true;
    const val = Number.parseFloat(m[1]!);
    const unit = m[2];
    if (unit === "ms") totalMs += val;
    else if (unit === "s") totalMs += val * 1000;
    else if (unit === "m") totalMs += val * 60_000;
    else if (unit === "h") totalMs += val * 3_600_000;
  }
  return matched ? Math.ceil(totalMs) : undefined;
}

/**
 * Returns the timestamp (epoch ms) of the most recent midnight in America/Los_Angeles
 * (Pacific Time), which is when Google AI Studio resets daily RPD quotas.
 */
export function getPacificMidnightMs(now: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date(now));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const elapsedTodayMs =
    ((get("hour") % 24) * 3600 + get("minute") * 60 + get("second")) * 1000;
  return now - elapsedTodayMs;
}

export function loadRecordedEvents(): RecordedUsageEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(EVENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecordedUsageEvent[];
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - ONE_DAY_MS;
    return parsed.filter((e) => e && typeof e.timestamp === "number" && e.timestamp >= cutoff);
  } catch {
    return [];
  }
}

export function saveRecordedEvents(events: RecordedUsageEvent[]): void {
  if (typeof window === "undefined") return;
  try {
    const cutoff = Date.now() - ONE_DAY_MS;
    const pruned = events.filter((e) => e.timestamp >= cutoff);
    window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(pruned));
  } catch {}
}

export function loadProviderHeaders(): Record<string, ProviderRateLimitHeaders> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(HEADERS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, ProviderRateLimitHeaders>;
  } catch {
    return {};
  }
}

export function saveProviderHeaders(
  headersByModel: Record<string, ProviderRateLimitHeaders>,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HEADERS_STORAGE_KEY, JSON.stringify(headersByModel));
  } catch {}
}

export interface ComputedQuotaSnapshot {
  config: ModelQuotaConfig;
  rpmUsed: number;
  rpmLimit: number;
  rpmPercent: number;
  tpmUsed: number;
  tpmLimit: number;
  tpmPercent: number;
  rpdUsed: number;
  rpdLimit?: number;
  rpdPercent?: number;
  overallPercent: number;
  ringPercent: number;
  isLiveHeaders: boolean;
  resetInSeconds: number | null;
  isOverLimit: boolean;
}

export function computeQuotaSnapshot(
  modelId: string,
  events: RecordedUsageEvent[],
  headersByModel: Record<string, ProviderRateLimitHeaders>,
  now: number,
  rateLimitedUntil?: number,
  googleTier: GoogleUsageTier = "free",
): ComputedQuotaSnapshot {
  const config = getModelQuotaConfig(modelId, googleTier);

  if (now <= 0) {
    return {
      config,
      rpmUsed: 0,
      rpmLimit: config.rpm,
      rpmPercent: 0,
      tpmUsed: 0,
      tpmLimit: config.tpm,
      tpmPercent: 0,
      rpdUsed: 0,
      rpdLimit: config.rpd,
      rpdPercent: config.rpd ? 0 : undefined,
      overallPercent: 0,
      ringPercent: 0,
      isLiveHeaders: false,
      resetInSeconds: null,
      isOverLimit: false,
    };
  }

  const minuteCutoff = now - ONE_MINUTE_MS;
  const dayCutoff =
    config.provider === "google"
      ? getPacificMidnightMs(now)
      : (() => {
          const d = new Date(now);
          d.setHours(0, 0, 0, 0);
          return d.getTime();
        })();

  const modelEvents = events.filter((e) => e.modelId === modelId);
  const minuteEvents = modelEvents.filter((e) => e.timestamp > minuteCutoff);
  const dayEvents = modelEvents.filter((e) => e.timestamp >= dayCutoff);

  let rpmUsed = minuteEvents.reduce((sum, e) => sum + e.requestsUsed, 0);
  let rpmLimit = config.rpm;
  let tpmUsed = minuteEvents.reduce((sum, e) => sum + e.tokensUsed, 0);
  let tpmLimit = config.tpm;
  const rpdUsed = dayEvents.reduce((sum, e) => sum + e.requestsUsed, 0);
  const rpdLimit = config.rpd;

  let isLiveHeaders = false;
  let resetInSeconds: number | null = null;

  const live = headersByModel[modelId];
  if (live) {
    const reqResetAt = live.resetRequestsMs !== undefined ? live.capturedAt + live.resetRequestsMs : 0;
    const tokResetAt = live.resetTokensMs !== undefined ? live.capturedAt + live.resetTokensMs : 0;

    if (
      live.limitRequests !== undefined &&
      live.remainingRequests !== undefined &&
      (reqResetAt === 0 || reqResetAt > now)
    ) {
      isLiveHeaders = true;
      rpmLimit = Math.max(1, live.limitRequests);
      rpmUsed = Math.max(0, live.limitRequests - live.remainingRequests);
      if (reqResetAt > now) {
        resetInSeconds = Math.ceil((reqResetAt - now) / 1000);
      }
    }

    if (
      live.limitTokens !== undefined &&
      live.remainingTokens !== undefined &&
      (tokResetAt === 0 || tokResetAt > now)
    ) {
      isLiveHeaders = true;
      tpmLimit = Math.max(1, live.limitTokens);
      tpmUsed = Math.max(0, live.limitTokens - live.remainingTokens);
      if (tokResetAt > now) {
        const tokSec = Math.ceil((tokResetAt - now) / 1000);
        resetInSeconds = resetInSeconds !== null ? Math.max(resetInSeconds, tokSec) : tokSec;
      }
    }
  }

  if (resetInSeconds === null && minuteEvents.length > 0) {
    const oldest = Math.min(...minuteEvents.map((e) => e.timestamp));
    const remainingMs = oldest + ONE_MINUTE_MS - now;
    if (remainingMs > 0) {
      resetInSeconds = Math.ceil(remainingMs / 1000);
    }
  }

  const forceLimited = rateLimitedUntil !== undefined && rateLimitedUntil > now;
  if (forceLimited) {
    const sec = Math.ceil((rateLimitedUntil - now) / 1000);
    resetInSeconds = resetInSeconds !== null ? Math.max(resetInSeconds, sec) : sec;
  }

  const rpmPercent = forceLimited ? 100 : (rpmUsed / Math.max(1, rpmLimit)) * 100;
  const tpmPercent = (tpmUsed / Math.max(1, tpmLimit)) * 100;
  const rpdPercent = rpdLimit ? (rpdUsed / Math.max(1, rpdLimit)) * 100 : undefined;

  const overallPercent = Math.max(rpmPercent, tpmPercent, rpdPercent ?? 0);
  const ringPercent = rpdPercent !== undefined ? rpdPercent : rpmPercent;
  const isOverLimit =
    forceLimited ||
    rpmUsed > rpmLimit ||
    tpmUsed > tpmLimit ||
    (rpdLimit !== undefined && rpdUsed > rpdLimit);

  return {
    config,
    rpmUsed,
    rpmLimit,
    rpmPercent,
    tpmUsed,
    tpmLimit,
    tpmPercent,
    rpdUsed,
    rpdLimit,
    rpdPercent,
    overallPercent,
    ringPercent,
    isLiveHeaders,
    resetInSeconds,
    isOverLimit,
  };
}
