import crypto from "node:crypto";
import { readJsonStore, writeJsonStore } from "@/lib/doodle-store";

const APP_LOCK_FILE = "app-lock.json";
const FACE_ID_FILE = "face-id.json";

export interface AppLockConfig {
  enabled: boolean;
  pinHash: string;
  faceEnabled: boolean;
}

interface FaceIdStore {
  faceImage: string;
}

const DEFAULT_APP_LOCK: AppLockConfig = {
  enabled: false,
  pinHash: "",
  faceEnabled: false,
};

function hashPin(pin: string): string {
  return crypto.createHash("sha256").update(`doodle-app-lock:${pin}`).digest("hex");
}

export function readAppLockConfig(): AppLockConfig {
  const stored = readJsonStore<Partial<AppLockConfig>>(
    APP_LOCK_FILE,
    DEFAULT_APP_LOCK,
  );
  const pinHash = typeof stored.pinHash === "string" ? stored.pinHash : "";
  return {
    enabled: Boolean(stored.enabled && pinHash),
    pinHash,
    faceEnabled: Boolean(stored.faceEnabled && pinHash),
  };
}

export function getRegisteredFaceImage(): string {
  const stored = readJsonStore<Partial<FaceIdStore>>(FACE_ID_FILE, {});
  return typeof stored.faceImage === "string" ? stored.faceImage : "";
}

export function hasRegisteredFace(): boolean {
  return Boolean(getRegisteredFaceImage());
}

export function enableAppLock(pin?: string): { ok: boolean; error?: string } {
  const current = readAppLockConfig();
  const cleanPin = pin?.trim() ?? "";
  if (cleanPin) {
    if (!/^\d{6}$/.test(cleanPin)) {
      return { ok: false, error: "PIN must be exactly 6 digits." };
    }
    writeJsonStore(APP_LOCK_FILE, {
      enabled: true,
      pinHash: hashPin(cleanPin),
      faceEnabled: current.faceEnabled,
    });
    return { ok: true };
  }

  if (!current.pinHash) {
    return { ok: false, error: "Set a 6-digit PIN to enable App Lock." };
  }

  writeJsonStore(APP_LOCK_FILE, {
    enabled: true,
    pinHash: current.pinHash,
    faceEnabled: current.faceEnabled,
  });
  return { ok: true };
}

export function disableAppLock(): void {
  const current = readAppLockConfig();
  writeJsonStore(APP_LOCK_FILE, {
    enabled: false,
    pinHash: current.pinHash,
    faceEnabled: current.faceEnabled,
  });
}

export function registerFaceId(faceImage: string): { ok: boolean; error?: string } {
  const current = readAppLockConfig();
  if (!current.pinHash) {
    return { ok: false, error: "Set up a 6-digit PIN first before registering Face ID." };
  }
  const clean = faceImage.replace(/^data:image\/\w+;base64,/, "").trim();
  if (!clean || clean.length < 100) {
    return { ok: false, error: "Invalid face image capture." };
  }
  writeJsonStore(FACE_ID_FILE, { faceImage: clean });
  writeJsonStore(APP_LOCK_FILE, {
    enabled: current.enabled,
    pinHash: current.pinHash,
    faceEnabled: true,
  });
  return { ok: true };
}

export function setFaceLockEnabled(enabled: boolean): { ok: boolean; error?: string } {
  const current = readAppLockConfig();
  if (enabled) {
    if (!current.pinHash) {
      return { ok: false, error: "Set up a 6-digit PIN first." };
    }
    if (!hasRegisteredFace()) {
      return { ok: false, error: "Register your Face ID first." };
    }
  }
  writeJsonStore(APP_LOCK_FILE, {
    enabled: current.enabled,
    pinHash: current.pinHash,
    faceEnabled: Boolean(enabled),
  });
  return { ok: true };
}

export function removeFaceId(): void {
  const current = readAppLockConfig();
  writeJsonStore(FACE_ID_FILE, { faceImage: "" });
  writeJsonStore(APP_LOCK_FILE, {
    enabled: current.enabled,
    pinHash: current.pinHash,
    faceEnabled: false,
  });
}

export function verifyAppLockPin(pin: string): boolean {
  const current = readAppLockConfig();
  if (!current.pinHash || !/^\d{6}$/.test(pin)) return false;
  const candidate = Buffer.from(hashPin(pin), "hex");
  const expected = Buffer.from(current.pinHash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}
