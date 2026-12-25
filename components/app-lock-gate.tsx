"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ScanFaceIcon } from "lucide-react";
import CodeSlots, { type CodeSlotsStatus } from "@/components/CodeSlots";
import { Button } from "@/components/ui/button";
import { getStoredGoogleApiKey } from "@/lib/api-key-storage";

export const APP_UNLOCKED_SESSION_KEY = "doodle_app_unlocked";
export const APP_LOCK_NOW_EVENT = "doodle-app-lock-now";
export const APP_UNLOCK_NOW_EVENT = "doodle-app-unlock-now";

export function AppLockGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<"checking" | "locked" | "unlocked">(
    "checking",
  );
  const [status, setStatus] = useState<CodeSlotsStatus>("idle");
  const [faceLockEnabled, setFaceLockEnabled] = useState(false);
  const [faceState, setFaceState] = useState<"idle" | "scanning" | "verified" | "failed">("idle");
  const faceVideoRef = useRef<HTMLVideoElement | null>(null);
  const faceStreamRef = useRef<MediaStream | null>(null);

  const stopFaceScan = useCallback(() => {
    faceStreamRef.current?.getTracks().forEach((t) => t.stop());
    faceStreamRef.current = null;
    if (faceVideoRef.current) faceVideoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const checkLock = async (forceLockIfEnabled = false) => {
      try {
        const res = await fetch("/api/app-lock", { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) setPhase("unlocked");
          return;
        }
        const data = (await res.json()) as {
          enabled?: boolean;
          faceEnabled?: boolean;
          hasFace?: boolean;
        };
        if (cancelled) return;

        setFaceLockEnabled(Boolean(data.faceEnabled && data.hasFace));

        if (!data.enabled) {
          setPhase("unlocked");
          return;
        }

        if (forceLockIfEnabled) {
          window.sessionStorage.removeItem(APP_UNLOCKED_SESSION_KEY);
          setStatus("idle");
          setPhase("locked");
          return;
        }

        const alreadyUnlocked =
          window.sessionStorage.getItem(APP_UNLOCKED_SESSION_KEY) === "1";
        setPhase(alreadyUnlocked ? "unlocked" : "locked");
      } catch {
        if (!cancelled) setPhase("unlocked");
      }
    };

    const handleLockNow = () => {
      void checkLock(true);
    };

    const handleUnlockNow = () => {
      if (cancelled) return;
      window.sessionStorage.setItem(APP_UNLOCKED_SESSION_KEY, "1");
      setStatus("success");
      setPhase("unlocked");
    };

    void checkLock(false);
    window.addEventListener(APP_LOCK_NOW_EVENT, handleLockNow);
    window.addEventListener(APP_UNLOCK_NOW_EVENT, handleUnlockNow);
    return () => {
      cancelled = true;
      window.removeEventListener(APP_LOCK_NOW_EVENT, handleLockNow);
      window.removeEventListener(APP_UNLOCK_NOW_EVENT, handleUnlockNow);
    };
  }, []);

  useEffect(() => {
    if (phase !== "locked") return;
    const focusInput = () => {
      const el = document.querySelector<HTMLInputElement>(
        'input[aria-label*="PIN" i], input[inputmode="numeric"], input[type="password"], input',
      );
      el?.focus();
    };
    const raf = requestAnimationFrame(focusInput);
    const t = setTimeout(focusInput, 80);
    window.addEventListener("focus", focusInput);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      window.removeEventListener("focus", focusInput);
    };
  }, [phase]);

  const runFaceVerification = useCallback(async () => {
    stopFaceScan();
    setFaceState("scanning");
    let cancelled = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } },
      });
      faceStreamRef.current = stream;
      if (faceVideoRef.current) {
        faceVideoRef.current.srcObject = stream;
        await faceVideoRef.current.play().catch(() => {});
      }

      // Wait briefly for camera exposure to settle
      for (let i = 0; i < 20; i++) {
        if (!faceStreamRef.current) {
          cancelled = true;
          break;
        }
        if (faceVideoRef.current && faceVideoRef.current.videoWidth > 0 && i >= 4) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      if (cancelled || !faceVideoRef.current || faceVideoRef.current.videoWidth === 0) {
        stopFaceScan();
        setFaceState("failed");
        return;
      }

      const video = faceVideoRef.current;
      const size = Math.min(400, video.videoWidth, video.videoHeight);
      const sx = Math.max(0, (video.videoWidth - size) / 2);
      const sy = Math.max(0, (video.videoHeight - size) / 2);
      const canvas = document.createElement("canvas");
      canvas.width = 360;
      canvas.height = 360;
      canvas.getContext("2d")?.drawImage(video, sx, sy, size, size, 0, 0, 360, 360);
      const faceImage = canvas.toDataURL("image/jpeg", 0.85);
      stopFaceScan();

      const apiKey = getStoredGoogleApiKey();
      const res = await fetch("/api/app-lock", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { "x-google-api-key": apiKey } : {}),
        },
        body: JSON.stringify({ action: "verify-face", faceImage }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setFaceState("verified");
        setStatus("success");
        window.sessionStorage.setItem(APP_UNLOCKED_SESSION_KEY, "1");
        setTimeout(() => setPhase("unlocked"), 450);
      } else {
        setFaceState("failed");
      }
    } catch {
      stopFaceScan();
      setFaceState("failed");
    }
  }, [stopFaceScan]);

  useEffect(() => {
    const isAppHidden = () =>
      Boolean((window as unknown as { __doodleAppHidden?: boolean }).__doodleAppHidden);

    const handleVisible = () => {
      if (phase === "locked" && faceLockEnabled) {
        void runFaceVerification();
      }
    };

    const handleHidden = () => {
      stopFaceScan();
      setFaceState("idle");
    };

    window.addEventListener("doodle-app-visible", handleVisible);
    window.addEventListener("doodle-app-hidden", handleHidden);

    if (phase === "locked" && faceLockEnabled && !isAppHidden()) {
      const t = setTimeout(() => {
        if (!isAppHidden()) void runFaceVerification();
      }, 200);
      return () => {
        clearTimeout(t);
        window.removeEventListener("doodle-app-visible", handleVisible);
        window.removeEventListener("doodle-app-hidden", handleHidden);
        stopFaceScan();
      };
    }
    stopFaceScan();
    return () => {
      window.removeEventListener("doodle-app-visible", handleVisible);
      window.removeEventListener("doodle-app-hidden", handleHidden);
    };
  }, [phase, faceLockEnabled, runFaceVerification, stopFaceScan]);

  if (phase === "checking") {
    return <div className="fixed inset-0 z-50 bg-[#09090b]" />;
  }

  if (phase === "locked") {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[#09090b] p-4">
        {faceLockEnabled && (
          <div className="flex flex-col items-center gap-2.5">
            <div
              className={`relative flex size-24 items-center justify-center overflow-hidden rounded-full border-2 bg-[#171719] transition-colors ${
                faceState === "verified"
                  ? "border-emerald-400"
                  : faceState === "failed"
                    ? "border-rose-400/70"
                    : "border-emerald-400/60"
              }`}
            >
              <video
                ref={faceVideoRef}
                autoPlay
                playsInline
                muted
                className={`size-full -scale-x-100 object-cover ${
                  faceState === "scanning" ? "opacity-100" : "opacity-0"
                }`}
              />
              {faceState !== "scanning" && (
                <ScanFaceIcon
                  className={`absolute size-9 ${
                    faceState === "verified"
                      ? "text-emerald-400"
                      : faceState === "failed"
                        ? "text-rose-400"
                        : "text-neutral-300"
                  }`}
                />
              )}
            </div>
            {faceState === "failed" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void runFaceVerification()}
                className="h-7 border-neutral-700 bg-neutral-900 text-xs text-neutral-200 hover:bg-neutral-800"
              >
                Retry Face ID
              </Button>
            )}
          </div>
        )}
        <CodeSlots
          length={6}
          mask
          autoFocus
          status={status}
          onChange={() => {
            if (status !== "idle") setStatus("idle");
          }}
          onComplete={async (code) => {
            try {
              const res = await fetch("/api/app-lock", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "verify", pin: code }),
              });
              const data = (await res.json()) as { ok?: boolean };
              if (data.ok) {
                setStatus("success");
                window.sessionStorage.setItem(APP_UNLOCKED_SESSION_KEY, "1");
                setTimeout(() => setPhase("unlocked"), 650);
              } else {
                setStatus("error");
              }
            } catch {
              setStatus("error");
            }
          }}
          accentColor="#76dcb4"
          inkColor="#f5f5f5"
          slotColor="#171719"
          digitColor="#fafafa"
          dangerColor="#ff8585"
          slotSize={48}
          gap={6}
          radius={12}
          bounce={0.2}
          settle={0.3}
          rise={8}
          cascade={20}
          ariaLabel="Enter 6-digit App Lock PIN"
        />
      </div>
    );
  }

  return <>{children}</>;
}
