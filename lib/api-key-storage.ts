"use client";

const GOOGLE_API_KEY_STORAGE = "doodle_google_api_key";
const OPENAI_API_KEY_STORAGE = "doodle_openai_api_key";
const GROQ_API_KEY_STORAGE = "doodle_groq_api_key";
const LIVE_VOICE_STORAGE = "doodle_live_voice";
const LIVE_REASONING_STORAGE = "doodle_live_reasoning";
const PC_CONTROL_STORAGE = "doodle_pc_control_enabled";

export const API_KEY_CHANGED_EVENT = "doodle-api-key-changed";
export const LIVE_SETTINGS_CHANGED_EVENT = "doodle-live-settings-changed";
export const OPEN_SETTINGS_EVENT = "doodle-open-settings";

export const LIVE_PRESET_VOICES = [
  "Kore",
  "Puck",
  "Charon",
  "Fenrir",
  "Aoede",
  "Zephyr",
] as const;

export const LIVE_THINKING_LEVELS = [
  { id: "minimal", label: "Minimal (Fast)" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
] as const;

export function getStoredGoogleApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(GOOGLE_API_KEY_STORAGE)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function setStoredGoogleApiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  try {
    if (trimmed) {
      window.localStorage.setItem(GOOGLE_API_KEY_STORAGE, trimmed);
    } else {
      window.localStorage.removeItem(GOOGLE_API_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
  window.dispatchEvent(new CustomEvent(API_KEY_CHANGED_EVENT));
}

export function clearStoredGoogleApiKey(): void {
  setStoredGoogleApiKey("");
}

export function getStoredOpenAiApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(OPENAI_API_KEY_STORAGE)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function setStoredOpenAiApiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  try {
    if (trimmed) {
      window.localStorage.setItem(OPENAI_API_KEY_STORAGE, trimmed);
    } else {
      window.localStorage.removeItem(OPENAI_API_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
  window.dispatchEvent(new CustomEvent(API_KEY_CHANGED_EVENT));
}

export function clearStoredOpenAiApiKey(): void {
  setStoredOpenAiApiKey("");
}

export function getStoredGroqApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(GROQ_API_KEY_STORAGE)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function setStoredGroqApiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  try {
    if (trimmed) {
      window.localStorage.setItem(GROQ_API_KEY_STORAGE, trimmed);
    } else {
      window.localStorage.removeItem(GROQ_API_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
  window.dispatchEvent(new CustomEvent(API_KEY_CHANGED_EVENT));
}

export function clearStoredGroqApiKey(): void {
  setStoredGroqApiKey("");
}

export function getStoredLiveVoice(): string {
  if (typeof window === "undefined") return "Charon";
  try {
    return window.localStorage.getItem(LIVE_VOICE_STORAGE)?.trim() || "Charon";
  } catch {
    return "Charon";
  }
}

export function setStoredLiveVoice(voice: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LIVE_VOICE_STORAGE, voice);
  } catch {
    // Ignore storage failures
  }
  window.dispatchEvent(new CustomEvent(LIVE_SETTINGS_CHANGED_EVENT));
}

export function getStoredLiveReasoning(): string {
  if (typeof window === "undefined") return "minimal";
  try {
    return (
      window.localStorage.getItem(LIVE_REASONING_STORAGE)?.trim() || "minimal"
    );
  } catch {
    return "minimal";
  }
}

export function setStoredLiveReasoning(level: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LIVE_REASONING_STORAGE, level);
  } catch {
    // Ignore storage failures
  }
  window.dispatchEvent(new CustomEvent(LIVE_SETTINGS_CHANGED_EVENT));
}

export function openSettingsDialog(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT));
}

export function getStoredPcControlEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = window.localStorage.getItem(PC_CONTROL_STORAGE);
    return val === null ? true : val !== "false";
  } catch {
    return true;
  }
}

export function setStoredPcControlEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PC_CONTROL_STORAGE, String(enabled));
  } catch {
    // Ignore storage failures
  }
  window.dispatchEvent(new CustomEvent(LIVE_SETTINGS_CHANGED_EVENT));
}
