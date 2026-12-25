"use client";

import { useSyncExternalStore } from "react";
import type { AgentMode } from "@/lib/agent-modes";

export type ThreadMode = AgentMode;
export type ThreadFilter = "all" | ThreadMode | "starred" | "pinned";

export interface ThreadMeta {
  mode?: ThreadMode;
  starred?: boolean;
  pinned?: boolean;
}

export type ThreadMetadataMap = Record<string, ThreadMeta>;

const THREAD_METADATA_KEY = "doodle_thread_metadata_v1";
const THREAD_METADATA_EVENT = "doodle:thread-metadata-change";
const EMPTY_MAP: ThreadMetadataMap = {};

let cachedRaw: string | null = null;
let cachedMap: ThreadMetadataMap = EMPTY_MAP;

export function isValidThreadMode(value: unknown): value is ThreadMode {
  return value === "personal" || value === "coding" || value === "study";
}

function readMetadataMap(): ThreadMetadataMap {
  if (typeof window === "undefined") return EMPTY_MAP;
  try {
    const raw = window.localStorage.getItem(THREAD_METADATA_KEY);
    if (raw === cachedRaw) return cachedMap;
    if (!raw) {
      cachedRaw = null;
      cachedMap = EMPTY_MAP;
      return cachedMap;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      cachedRaw = raw;
      cachedMap = EMPTY_MAP;
      return cachedMap;
    }
    cachedRaw = raw;
    cachedMap = parsed as ThreadMetadataMap;
    return cachedMap;
  } catch {
    return EMPTY_MAP;
  }
}

function writeMetadataMap(next: ThreadMetadataMap): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(next);
    cachedRaw = serialized;
    cachedMap = next;
    window.localStorage.setItem(THREAD_METADATA_KEY, serialized);
    window.dispatchEvent(new Event(THREAD_METADATA_EVENT));
  } catch {
    // Ignore storage quota or serialization errors
  }
}

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THREAD_METADATA_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(THREAD_METADATA_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(THREAD_METADATA_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function getServerSnapshot(): ThreadMetadataMap {
  return EMPTY_MAP;
}

export function useAllThreadMetadata(): ThreadMetadataMap {
  return useSyncExternalStore(subscribe, readMetadataMap, getServerSnapshot);
}

export function resolveThreadMeta(
  map: ThreadMetadataMap,
  threadId: string | undefined,
  remoteId?: string,
): { mode: ThreadMode; starred: boolean; pinned: boolean } {
  const entry =
    (threadId ? map[threadId] : undefined) ??
    (remoteId ? map[remoteId] : undefined);
  return {
    mode: isValidThreadMode(entry?.mode) ? entry.mode : "personal",
    starred: Boolean(entry?.starred),
    pinned: Boolean(entry?.pinned),
  };
}

export function useThreadMetadata(
  threadId: string | undefined,
  remoteId?: string,
): { mode: ThreadMode; starred: boolean; pinned: boolean } {
  const map = useAllThreadMetadata();
  return resolveThreadMeta(map, threadId, remoteId);
}

function updateThreadEntry(
  threadId: string,
  updater: (prev: ThreadMeta) => ThreadMeta,
): void {
  if (!threadId) return;
  const current = readMetadataMap();
  const prev = current[threadId] ?? {};
  const updated = updater(prev);
  const next: ThreadMetadataMap = {
    ...current,
    [threadId]: updated,
  };
  writeMetadataMap(next);
}

export function setThreadMode(threadId: string, mode: ThreadMode): void {
  updateThreadEntry(threadId, (prev) =>
    prev.mode === mode ? prev : { ...prev, mode },
  );
}

export function ensureThreadMode(threadId: string, mode: ThreadMode): void {
  if (!threadId) return;
  const current = readMetadataMap();
  if (isValidThreadMode(current[threadId]?.mode)) return;
  updateThreadEntry(threadId, (prev) => ({ ...prev, mode }));
}

export function toggleThreadStarred(threadId: string): void {
  updateThreadEntry(threadId, (prev) => ({
    ...prev,
    starred: !prev.starred,
  }));
}

export function toggleThreadPinned(threadId: string): void {
  updateThreadEntry(threadId, (prev) => ({
    ...prev,
    pinned: !prev.pinned,
  }));
}
