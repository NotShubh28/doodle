import { readJsonStore, writeJsonStore } from "@/lib/doodle-store";

const ACTIVITY_FILE = "activity-log.json";
const MAX_EVENTS = 200;

export type DoodleActivityType = "discord_chat" | "fallback" | "error";

export interface DoodleActivityEvent {
  id: string;
  timestamp: string;
  type: DoodleActivityType;
  source: string;
  locationLabel?: string;
  senderName?: string;
  userMessage?: string;
  botReply?: string;
  modelUsed?: string;
  primaryModel?: string;
  fallbackModel?: string;
  reason?: string;
  message?: string;
}

interface ActivityStore {
  lastSeenAt: string;
  events: DoodleActivityEvent[];
}

const DEFAULT_STORE: ActivityStore = {
  lastSeenAt: new Date(0).toISOString(),
  events: [],
};

function readStore(): ActivityStore {
  const data = readJsonStore<Partial<ActivityStore>>(
    ACTIVITY_FILE,
    DEFAULT_STORE,
  );
  return {
    lastSeenAt: data.lastSeenAt || DEFAULT_STORE.lastSeenAt,
    events: Array.isArray(data.events) ? data.events : [],
  };
}

export function recordDoodleActivity(
  event: Omit<DoodleActivityEvent, "id" | "timestamp">,
): void {
  const store = readStore();
  const entry: DoodleActivityEvent = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...event,
  };
  store.events.unshift(entry);
  if (store.events.length > MAX_EVENTS) {
    store.events = store.events.slice(0, MAX_EVENTS);
  }
  writeJsonStore(ACTIVITY_FILE, store);
}

export function getPendingBriefing() {
  const store = readStore();
  const lastSeenMs = Date.parse(store.lastSeenAt) || 0;
  const unread = store.events.filter(
    (e) => (Date.parse(e.timestamp) || 0) > lastSeenMs,
  );

  const chats = unread.filter((e) => e.type === "discord_chat");
  const fallbacks = unread.filter((e) => e.type === "fallback");
  const errors = unread.filter((e) => e.type === "error");

  return {
    unreadCount: unread.length,
    lastSeenAt: store.lastSeenAt,
    chats,
    fallbacks,
    errors,
  };
}

export function markBriefingSeen(): void {
  const store = readStore();
  store.lastSeenAt = new Date().toISOString();
  writeJsonStore(ACTIVITY_FILE, store);
}

export function clearActivityLog(): void {
  writeJsonStore(ACTIVITY_FILE, {
    lastSeenAt: new Date().toISOString(),
    events: [],
  });
}
