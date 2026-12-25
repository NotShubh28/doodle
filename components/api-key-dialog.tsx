"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  CameraIcon,
  CheckCircle2Icon,
  EyeIcon,
  EyeOffIcon,
  ExternalLinkIcon,
  ScanFaceIcon,
  SettingsIcon,
  Trash2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import CodeSlots from "@/components/CodeSlots";
import { APP_UNLOCKED_SESSION_KEY } from "@/components/app-lock-gate";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import {
  API_KEY_CHANGED_EVENT,
  clearStoredGoogleApiKey,
  clearStoredGroqApiKey,
  clearStoredOpenAiApiKey,
  getStoredGoogleApiKey,
  getStoredGroqApiKey,
  getStoredLiveReasoning,
  getStoredLiveVoice,
  getStoredOpenAiApiKey,
  getStoredPcControlEnabled,
  LIVE_PRESET_VOICES,
  LIVE_THINKING_LEVELS,
  OPEN_SETTINGS_EVENT,
  setStoredGoogleApiKey,
  setStoredGroqApiKey,
  setStoredLiveReasoning,
  setStoredLiveVoice,
  setStoredOpenAiApiKey,
  setStoredPcControlEnabled,
} from "@/lib/api-key-storage";

export function SettingsSidebarButton() {
  const apiKeyInputId = useId();
  const openAiKeyInputId = useId();
  const groqKeyInputId = useId();
  const voiceSelectId = useId();
  const reasoningSelectId = useId();
  const colabUrlInputId = useId();
  const colabKeyInputId = useId();

  const [open, setOpen] = useState(false);
  const [storedKey, setStoredKey] = useState("");
  const [draftKey, setDraftKey] = useState("");
  const [storedOpenAiKey, setStoredOpenAiKey] = useState("");
  const [draftOpenAiKey, setDraftOpenAiKey] = useState("");
  const [storedGroqKey, setStoredGroqKey] = useState("");
  const [draftGroqKey, setDraftGroqKey] = useState("");
  const [draftVoice, setDraftVoice] = useState("Charon");
  const [draftReasoning, setDraftReasoning] = useState("minimal");
  const [draftPcControl, setDraftPcControl] = useState(true);
  const [runAtStartup, setRunAtStartup] = useState(true);
  const [liveHotkey, setLiveHotkey] = useState("CommandOrControl+Return");
  const [recordingHotkey, setRecordingHotkey] = useState(false);
  const [hotkeyError, setHotkeyError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [showOpenAiKey, setShowOpenAiKey] = useState(false);
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [hasServerGeminiKey, setHasServerGeminiKey] = useState(false);
  const [hasServerOpenAiKey, setHasServerOpenAiKey] = useState(false);
  const [hasServerGroqKey, setHasServerGroqKey] = useState(false);
  const [colabUrl, setColabUrl] = useState("");
  const [colabApiKey, setColabApiKey] = useState("");
  const [colabStatus, setColabStatus] = useState<
    "unconfigured" | "online" | "offline"
  >("unconfigured");
  const [colabModelLabel, setColabModelLabel] = useState("");
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [hasAppLockPin, setHasAppLockPin] = useState(false);
  const [draftPin, setDraftPin] = useState("");
  const [appLockError, setAppLockError] = useState("");
  const [faceLockEnabled, setFaceLockEnabled] = useState(false);
  const [hasFaceId, setHasFaceId] = useState(false);
  const [faceCaptureOpen, setFaceCaptureOpen] = useState(false);
  const [faceSaving, setFaceSaving] = useState(false);
  const [faceStatusMsg, setFaceStatusMsg] = useState("");
  const faceVideoRef = useRef<HTMLVideoElement | null>(null);
  const faceStreamRef = useRef<MediaStream | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const syncState = () => {
      const current = getStoredGoogleApiKey();
      const currentOpenAi = getStoredOpenAiApiKey();
      const currentGroq = getStoredGroqApiKey();
      setStoredKey(current);
      setDraftKey(current);
      setStoredOpenAiKey(currentOpenAi);
      setDraftOpenAiKey(currentOpenAi);
      setStoredGroqKey(currentGroq);
      setDraftGroqKey(currentGroq);
      setDraftVoice(getStoredLiveVoice());
      setDraftReasoning(getStoredLiveReasoning());
      setDraftPcControl(getStoredPcControlEnabled());
    };
    const handleOpen = () => {
      syncState();
      setOpen(true);
    };

    syncState();
    window.addEventListener(API_KEY_CHANGED_EVENT, syncState);
    window.addEventListener("storage", syncState);
    window.addEventListener(OPEN_SETTINGS_EVENT, handleOpen);

    fetch("/api/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (typeof data.hasServerGeminiKey === "boolean") {
          setHasServerGeminiKey(data.hasServerGeminiKey);
        }
        if (typeof data.hasServerOpenAiKey === "boolean") {
          setHasServerOpenAiKey(data.hasServerOpenAiKey);
        }
        if (typeof data.hasServerGroqKey === "boolean") {
          setHasServerGroqKey(data.hasServerGroqKey);
        }
      })
      .catch(() => {});

    fetch("/api/colab")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setColabUrl(typeof data.baseUrl === "string" ? data.baseUrl : "");
        setColabStatus(data.status ?? "unconfigured");
        setColabModelLabel(data.models?.[0]?.name || data.modelName || "");
      })
      .catch(() => {});

    fetch("/api/app-lock")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setAppLockEnabled(Boolean(data.enabled));
        setHasAppLockPin(Boolean(data.hasPin));
        setFaceLockEnabled(Boolean(data.faceEnabled));
        setHasFaceId(Boolean(data.hasFace));
      })
      .catch(() => {});

    fetch("/api/startup")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.enabled === "boolean") {
          setRunAtStartup(data.enabled);
        }
      })
      .catch(() => {});

    fetch("/api/live-hotkey")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.accelerator === "string") {
          setLiveHotkey(data.accelerator);
        }
      })
      .catch(() => {});

    return () => {
      window.removeEventListener(API_KEY_CHANGED_EVENT, syncState);
      window.removeEventListener("storage", syncState);
      window.removeEventListener(OPEN_SETTINGS_EVENT, handleOpen);
    };
  }, []);

  const stopFaceCamera = () => {
    faceStreamRef.current?.getTracks().forEach((t) => t.stop());
    faceStreamRef.current = null;
    if (faceVideoRef.current) faceVideoRef.current.srcObject = null;
    setFaceCaptureOpen(false);
  };

  useEffect(() => {
    if (!open) stopFaceCamera();
    return () => {
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      faceStreamRef.current = null;
    };
  }, [open]);

  const startFaceCapture = async () => {
    setAppLockError("");
    setFaceStatusMsg("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } },
      });
      faceStreamRef.current = stream;
      setFaceCaptureOpen(true);
      requestAnimationFrame(() => {
        if (faceVideoRef.current) {
          faceVideoRef.current.srcObject = stream;
          void faceVideoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setAppLockError("Camera unavailable. Allow camera access to register Face ID.");
    }
  };

  const handleRegisterFace = async () => {
    const video = faceVideoRef.current;
    if (!video || video.videoWidth === 0) {
      setAppLockError("Camera is still warming up. Try again in a moment.");
      return;
    }
    setFaceSaving(true);
    setAppLockError("");
    try {
      if (!hasAppLockPin) {
        if (!/^\d{6}$/.test(draftPin)) {
          setAppLockError("Enter a 6-digit PIN first to register Face ID.");
          setFaceSaving(false);
          return;
        }
        const pinRes = await fetch("/api/app-lock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "enable", pin: draftPin }),
        });
        if (!pinRes.ok) {
          setAppLockError("Failed to save PIN before Face ID registration.");
          setFaceSaving(false);
          return;
        }
        const pinData = await pinRes.json();
        setAppLockEnabled(Boolean(pinData.enabled));
        setHasAppLockPin(Boolean(pinData.hasPin));
        setDraftPin("");
        window.sessionStorage.setItem(APP_UNLOCKED_SESSION_KEY, "1");
      }

      const size = Math.min(400, video.videoWidth, video.videoHeight);
      const sx = Math.max(0, (video.videoWidth - size) / 2);
      const sy = Math.max(0, (video.videoHeight - size) / 2);
      const canvas = document.createElement("canvas");
      canvas.width = 360;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(video, sx, sy, size, size, 0, 0, 360, 360);
      const faceImage = canvas.toDataURL("image/jpeg", 0.85);

      const res = await fetch("/api/app-lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register-face", faceImage }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAppLockError(data.error || "Failed to register Face ID.");
      } else {
        setHasFaceId(true);
        setFaceLockEnabled(true);
        setFaceStatusMsg("Face ID registered.");
        stopFaceCamera();
      }
    } catch {
      setAppLockError("Failed to register Face ID.");
    } finally {
      setFaceSaving(false);
    }
  };

  const handleRemoveFace = async () => {
    setAppLockError("");
    setFaceStatusMsg("");
    try {
      const res = await fetch("/api/app-lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove-face" }),
      });
      if (res.ok) {
        setHasFaceId(false);
        setFaceLockEnabled(false);
        setFaceStatusMsg("Face ID removed.");
      }
    } catch {}
  };

  const isConfigured = Boolean(storedKey) || hasServerGeminiKey;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setAppLockError("");

    if (appLockEnabled && !hasAppLockPin && !/^\d{6}$/.test(draftPin)) {
      setAppLockError("Please enter a 6-digit PIN to enable App Lock.");
      return;
    }

    setSaving(true);
    setStoredGoogleApiKey(draftKey);
    setStoredOpenAiApiKey(draftOpenAiKey);
    setStoredGroqApiKey(draftGroqKey);
    setStoredLiveVoice(draftVoice);
    setStoredLiveReasoning(draftReasoning);
    setStoredPcControlEnabled(draftPcControl);
    try {
      const discordSyncHeaders: Record<string, string> = {};
      if (draftKey.trim()) discordSyncHeaders["x-google-api-key"] = draftKey.trim();
      if (draftOpenAiKey.trim()) discordSyncHeaders["x-openai-api-key"] = draftOpenAiKey.trim();
      if (draftGroqKey.trim()) discordSyncHeaders["x-groq-api-key"] = draftGroqKey.trim();
      if (Object.keys(discordSyncHeaders).length > 0) {
        void fetch("/api/discord", { headers: discordSyncHeaders }).catch(() => {});
      }
      const lockRes = await fetch("/api/app-lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          appLockEnabled
            ? {
                action: "enable",
                ...(draftPin.length === 6 ? { pin: draftPin } : {}),
              }
            : { action: "disable" },
        ),
      });
      if (lockRes.ok) {
        const lockData = await lockRes.json();
        setAppLockEnabled(Boolean(lockData.enabled));
        setHasAppLockPin(Boolean(lockData.hasPin));
        setDraftPin("");
        if (lockData.enabled) {
          window.sessionStorage.setItem(APP_UNLOCKED_SESSION_KEY, "1");
          if (hasFaceId) {
            const faceRes = await fetch("/api/app-lock", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: faceLockEnabled ? "enable-face" : "disable-face",
              }),
            });
            if (faceRes.ok) {
              const faceData = await faceRes.json();
              setFaceLockEnabled(Boolean(faceData.faceEnabled));
              setHasFaceId(Boolean(faceData.hasFace));
            }
          }
        }
      }

      const startupRes = await fetch("/api/startup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: runAtStartup }),
      });
      if (startupRes.ok) {
        const startupData = await startupRes.json();
        setRunAtStartup(Boolean(startupData.enabled));
      }

      const hotkeyRes = await fetch("/api/live-hotkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accelerator: liveHotkey }),
      });
      if (hotkeyRes.ok) {
        const hotkeyData = await hotkeyRes.json();
        if (typeof hotkeyData.accelerator === "string") {
          setLiveHotkey(hotkeyData.accelerator);
        }
      }

      const res = await fetch("/api/colab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: colabUrl.trim(),
          ...(colabApiKey.trim() ? { apiKey: colabApiKey.trim() } : {}),
          enabled: Boolean(colabUrl.trim()),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setColabStatus(data.status ?? "unconfigured");
        setColabModelLabel(data.models?.[0]?.name || data.modelName || "");
        setColabApiKey("");
        window.dispatchEvent(new CustomEvent(API_KEY_CHANGED_EVENT));
      }
    } catch {
      // Ignore network errors on save
    } finally {
      setSaving(false);
    }
    setOpen(false);
  };

  const handleClearKey = () => {
    clearStoredGoogleApiKey();
    clearStoredOpenAiApiKey();
    clearStoredGroqApiKey();
    setDraftKey("");
    setDraftOpenAiKey("");
    setDraftGroqKey("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          setDraftKey(getStoredGoogleApiKey());
          setDraftOpenAiKey(getStoredOpenAiApiKey());
          setDraftGroqKey(getStoredGroqApiKey());
          setDraftVoice(getStoredLiveVoice());
          setDraftReasoning(getStoredLiveReasoning());
          setDraftPcControl(getStoredPcControlEnabled());
          fetch("/api/startup")
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (data && typeof data.enabled === "boolean") {
                setRunAtStartup(data.enabled);
              }
            })
            .catch(() => {});
          fetch("/api/live-hotkey")
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (data && typeof data.accelerator === "string") {
                setLiveHotkey(data.accelerator);
              }
            })
            .catch(() => {});
          setRecordingHotkey(false);
          setHotkeyError(null);
        }
      }}
    >
      <DialogTrigger
        render={
          <SidebarMenuButton
            size="lg"
            tooltip="Settings"
            aria-label="Settings"
          />
        }
      >
        <div className="aui-sidebar-footer-icon-wrapper relative flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-white text-neutral-900">
          <SettingsIcon
            className="aui-sidebar-footer-icon size-4"
            aria-hidden="true"
          />
          <span
            className={
              isConfigured
                ? "ring-sidebar absolute -end-0.5 -top-0.5 size-2 rounded-full bg-emerald-500 ring-2"
                : "ring-sidebar absolute -end-0.5 -top-0.5 size-2 rounded-full bg-amber-500 ring-2"
            }
            aria-hidden="true"
          />
        </div>
        <div className="aui-sidebar-footer-heading flex flex-col gap-0.5 leading-none group-data-[collapsible=icon]:hidden">
          <span className="aui-sidebar-footer-title font-semibold">
            Settings
          </span>
          <span className="text-muted-foreground text-xs">
            {storedKey
              ? "API Key Saved"
              : hasServerGeminiKey
                ? "Env Key Active"
                : "Add API Key"}
          </span>
        </div>
      </DialogTrigger>

      <DialogContent className="flex max-h-[calc(100vh-2rem)] flex-col overflow-hidden sm:max-w-md">
        <DialogHeader className="shrink-0">
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Configure your Google AI Studio API key and Gemini 4 Live voice &
            reasoning preferences.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pe-1">
          <div className="bg-muted/50 flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
            <span className="text-muted-foreground">API Key Status</span>
            <span className="flex items-center gap-1.5 font-medium">
              <CheckCircle2Icon
                className={
                  isConfigured
                    ? "size-3.5 text-emerald-500"
                    : "text-muted-foreground size-3.5"
                }
                aria-hidden="true"
              />
              {storedKey
                ? "Using browser Google AI Studio key"
                : hasServerGeminiKey
                  ? "Using server GEMINI_API_KEY"
                  : "Not configured"}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor={apiKeyInputId}>Google AI Studio API Key</Label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
              >
                Get key
                <ExternalLinkIcon className="size-3" aria-hidden="true" />
              </a>
            </div>

            <div className="relative flex items-center">
              <Input
                id={apiKeyInputId}
                type={showKey ? "text" : "password"}
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="AIzaSy..."
                autoComplete="off"
                spellCheck={false}
                className="pe-9 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="text-muted-foreground hover:text-foreground absolute end-2.5 inline-flex size-6 items-center justify-center rounded-sm"
              >
                {showKey ? (
                  <EyeOffIcon className="size-3.5" aria-hidden="true" />
                ) : (
                  <EyeIcon className="size-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Label htmlFor={openAiKeyInputId}>OpenAI API Key</Label>
                {hasServerOpenAiKey && !storedOpenAiKey && (
                  <span className="text-muted-foreground text-[10px]">
                    (Env active)
                  </span>
                )}
              </div>
              <a
                href="https://platform.openai.com/api-keys"
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
              >
                Get key
                <ExternalLinkIcon className="size-3" aria-hidden="true" />
              </a>
            </div>

            <div className="relative flex items-center">
              <Input
                id={openAiKeyInputId}
                type={showOpenAiKey ? "text" : "password"}
                value={draftOpenAiKey}
                onChange={(e) => setDraftOpenAiKey(e.target.value)}
                placeholder="sk-..."
                autoComplete="off"
                spellCheck={false}
                className="pe-9 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowOpenAiKey((prev) => !prev)}
                aria-label={
                  showOpenAiKey ? "Hide OpenAI API key" : "Show OpenAI API key"
                }
                className="text-muted-foreground hover:text-foreground absolute end-2.5 inline-flex size-6 items-center justify-center rounded-sm"
              >
                {showOpenAiKey ? (
                  <EyeOffIcon className="size-3.5" aria-hidden="true" />
                ) : (
                  <EyeIcon className="size-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Label htmlFor={groqKeyInputId}>Groq API Key</Label>
                {hasServerGroqKey && !storedGroqKey && (
                  <span className="text-muted-foreground text-[10px]">
                    (Env active)
                  </span>
                )}
              </div>
              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
              >
                Get key
                <ExternalLinkIcon className="size-3" aria-hidden="true" />
              </a>
            </div>

            <div className="relative flex items-center">
              <Input
                id={groqKeyInputId}
                type={showGroqKey ? "text" : "password"}
                value={draftGroqKey}
                onChange={(e) => setDraftGroqKey(e.target.value)}
                placeholder="gsk_..."
                autoComplete="off"
                spellCheck={false}
                className="pe-9 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowGroqKey((prev) => !prev)}
                aria-label={
                  showGroqKey ? "Hide Groq API key" : "Show Groq API key"
                }
                className="text-muted-foreground hover:text-foreground absolute end-2.5 inline-flex size-6 items-center justify-center rounded-sm"
              >
                {showGroqKey ? (
                  <EyeOffIcon className="size-3.5" aria-hidden="true" />
                ) : (
                  <EyeIcon className="size-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={voiceSelectId}>Live Voice</Label>
              <select
                id={voiceSelectId}
                value={draftVoice}
                onChange={(e) => setDraftVoice(e.target.value)}
                className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-2.5 py-0 text-sm leading-[34px] outline-none focus-visible:ring-1"
              >
                {LIVE_PRESET_VOICES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={reasoningSelectId}>Live Reasoning</Label>
              <select
                id={reasoningSelectId}
                value={draftReasoning}
                onChange={(e) => setDraftReasoning(e.target.value)}
                className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-2.5 py-0 text-sm leading-[34px] outline-none focus-visible:ring-1"
              >
                {LIVE_THINKING_LEVELS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="bg-muted/40 flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">PC Control (Turbo)</span>
              <span className="text-muted-foreground text-xs">
                Direct keyboard, mouse & app launch (asks only for delete/destructive commands)
              </span>
            </div>
            <input
              type="checkbox"
              checked={draftPcControl}
              onChange={(e) => setDraftPcControl(e.target.checked)}
              className="size-4 accent-emerald-500"
            />
          </label>

          <div className="bg-muted/40 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">Run at Startup</span>
              <span className="text-muted-foreground text-xs">
                Automatically launch Doodle when your PC turns on
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={runAtStartup}
              aria-label="Run Doodle automatically at startup"
              onClick={() => setRunAtStartup((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                runAtStartup
                  ? "border-emerald-500/60 bg-emerald-500"
                  : "border-border bg-muted"
              }`}
            >
              <span
                className={`pointer-events-none block size-3.5 rounded-full bg-white shadow-sm transition-transform ${
                  runAtStartup ? "translate-x-4" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          <div className="bg-muted/40 flex flex-col gap-1.5 rounded-lg border px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Live Mode Hotkey</span>
                <span className="text-muted-foreground text-xs">
                  Toggle Live Mode in Dynamic Island from anywhere
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setHotkeyError(null);
                    setRecordingHotkey((prev) => !prev);
                  }}
                  onKeyDown={(e) => {
                    if (!recordingHotkey) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === "Escape") {
                      setRecordingHotkey(false);
                      setHotkeyError(null);
                      return;
                    }
                    const ignored = new Set(["Control", "Shift", "Alt", "Meta"]);
                    if (ignored.has(e.key)) return;
                    const parts: string[] = [];
                    if (e.ctrlKey || e.metaKey) parts.push("CommandOrControl");
                    if (e.altKey) parts.push("Alt");
                    if (e.shiftKey) parts.push("Shift");
                    const keyMap: Record<string, string> = {
                      Enter: "Return",
                      " ": "Space",
                      ArrowUp: "Up",
                      ArrowDown: "Down",
                      ArrowLeft: "Left",
                      ArrowRight: "Right",
                    };
                    const keyName =
                      keyMap[e.key] ||
                      (e.key.length === 1 ? e.key.toUpperCase() : e.key);
                    const isFnKey = /^F([1-9]|1[0-9]|2[0-4])$/i.test(keyName);
                    if (parts.length === 0 && !isFnKey) {
                      setHotkeyError("Include Ctrl, Alt, Shift, or a function key.");
                      return;
                    }
                    parts.push(keyName);
                    setLiveHotkey(parts.join("+"));
                    setRecordingHotkey(false);
                    setHotkeyError(null);
                  }}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                    recordingHotkey
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "bg-background hover:bg-accent text-foreground"
                  }`}
                  title="Click to record a new hotkey"
                >
                  {recordingHotkey
                    ? "Press keys…"
                    : liveHotkey
                        .replace("CommandOrControl", "Ctrl")
                        .replace("Return", "Enter")
                        .replaceAll("+", " + ")}
                </button>
                {liveHotkey !== "CommandOrControl+Return" && (
                  <button
                    type="button"
                    onClick={() => {
                      setLiveHotkey("CommandOrControl+Return");
                      setRecordingHotkey(false);
                      setHotkeyError(null);
                    }}
                    className="text-muted-foreground hover:text-foreground text-[11px] underline-offset-2 hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            {hotkeyError && (
              <span className="text-destructive text-[11px]">{hotkeyError}</span>
            )}
          </div>

          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                Google Colab (GGUF Backend)
              </span>
              <span
                className={
                  colabStatus === "online"
                    ? "text-xs font-medium text-emerald-500"
                    : colabStatus === "offline"
                      ? "text-destructive text-xs font-medium"
                      : "text-muted-foreground text-xs"
                }
              >
                {colabStatus === "online"
                  ? `Online${colabModelLabel ? ` · ${colabModelLabel}` : ""}`
                  : colabStatus === "offline"
                    ? "Offline / Unreachable"
                    : "Not configured"}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={colabUrlInputId} className="text-xs">
                Tunnel URL (Cloudflare / ngrok)
              </Label>
              <Input
                id={colabUrlInputId}
                type="url"
                value={colabUrl}
                onChange={(e) => setColabUrl(e.target.value)}
                placeholder="https://xxxx.trycloudflare.com"
                autoComplete="off"
                spellCheck={false}
                className="font-mono text-xs"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={colabKeyInputId} className="text-xs">
                Colab API Key (optional)
              </Label>
              <Input
                id={colabKeyInputId}
                type="password"
                value={colabApiKey}
                onChange={(e) => setColabApiKey(e.target.value)}
                placeholder="Leave blank to keep existing or none"
                autoComplete="off"
                spellCheck={false}
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <label className="flex cursor-pointer items-center justify-between">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">
                  App Lock (6-Digit PIN)
                </span>
                <span className="text-muted-foreground text-xs">
                  Require a 6-digit PIN whenever Doodle is opened
                </span>
              </div>
              <input
                type="checkbox"
                checked={appLockEnabled}
                onChange={(e) => {
                  setAppLockEnabled(e.target.checked);
                  setAppLockError("");
                }}
                className="size-4 accent-emerald-500"
              />
            </label>
            {appLockEnabled && (
              <div className="flex flex-col gap-1.5 pt-1">
                <span className="text-muted-foreground text-xs">
                  {hasAppLockPin
                    ? "Enter a new 6-digit PIN (or leave blank to keep current PIN)"
                    : "Set your 6-digit PIN"}
                </span>
                <CodeSlots
                  length={6}
                  mask
                  value={draftPin}
                  onChange={(code) => {
                    setDraftPin(code);
                    if (appLockError) setAppLockError("");
                  }}
                  slotSize={36}
                  gap={4}
                  radius={10}
                  ariaLabel="Set 6-digit App Lock PIN"
                />

                <div className="mt-2 flex flex-col gap-2 border-t pt-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <ScanFaceIcon className="text-muted-foreground size-4" />
                      <span className="text-xs font-medium">
                        Face Recognition (Face ID)
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={faceLockEnabled}
                      disabled={!hasFaceId}
                      onChange={(e) => setFaceLockEnabled(e.target.checked)}
                      className="size-4 accent-emerald-500 disabled:opacity-40"
                      aria-label="Enable Face Lock"
                    />
                  </div>
                  <span className="text-muted-foreground text-xs">
                    {!(hasAppLockPin || /^\d{6}$/.test(draftPin))
                      ? "Set your 6-digit PIN above to register Face ID."
                      : hasFaceId
                        ? "Face ID is registered. Enable to unlock with your face."
                        : "Register your face to unlock Doodle without typing your PIN."}
                  </span>

                  {(hasAppLockPin || /^\d{6}$/.test(draftPin)) && !faceCaptureOpen && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={startFaceCapture}
                        className="gap-1.5"
                      >
                        <CameraIcon className="size-3.5" />
                        {hasFaceId ? "Re-register Face ID" : "Register Face ID"}
                      </Button>
                      {hasFaceId && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleRemoveFace}
                          className="text-destructive hover:text-destructive"
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  )}

                  {faceCaptureOpen && (
                    <div className="flex flex-col items-center gap-2 rounded-lg border bg-black/30 p-3">
                      <div className="size-28 overflow-hidden rounded-full border-2 border-emerald-400/60 bg-black">
                        <video
                          ref={faceVideoRef}
                          autoPlay
                          playsInline
                          muted
                          className="size-full -scale-x-100 object-cover"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleRegisterFace}
                          disabled={faceSaving}
                        >
                          {faceSaving ? "Saving..." : "Capture & Save"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={stopFaceCamera}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {faceStatusMsg && (
                    <span className="text-xs text-emerald-500">
                      {faceStatusMsg}
                    </span>
                  )}
                </div>

                {appLockError && (
                  <span className="text-destructive text-xs">
                    {appLockError}
                  </span>
                )}
              </div>
            )}
          </div>
          </div>

          <DialogFooter className="shrink-0 flex-row justify-between pt-3 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearKey}
              disabled={
                !storedKey &&
                !draftKey &&
                !storedOpenAiKey &&
                !draftOpenAiKey &&
                !storedGroqKey &&
                !draftGroqKey
              }
              className="text-muted-foreground hover:text-destructive gap-1.5"
            >
              <Trash2Icon className="size-3.5" aria-hidden="true" />
              Clear Keys
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
