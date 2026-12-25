"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  GoogleGenAI,
  Modality,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import {
  CheckIcon,
  MicIcon,
  MicOffIcon,
  PhoneOffIcon,
  RefreshCwIcon,
  SettingsIcon,
  ShieldAlertIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { useAui } from "@assistant-ui/react";
import { playLiveConnectedSound } from "@/lib/live-sound";
import { useLiveMode } from "@/components/live-mode-context";
import SignalOrb, { type SignalOrbState } from "@/components/SignalOrb";
import { type VoiceOrbState } from "@/components/voice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getStoredGoogleApiKey,
  getStoredLiveReasoning,
  getStoredLiveVoice,
  getStoredPcControlEnabled,
  openSettingsDialog,
} from "@/lib/api-key-storage";
import {
  DOODLE_OWNER_LOYALTY_RULE,
  getLivePcFunctionDeclarations,
  getLiveScreenShareDeclarations,
  LIVE_SCREEN_SHARE_PROMPT,
  PC_SYSTEM_PROMPT,
  PC_TOOL_NAMES,
} from "@/lib/pc-tools";

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function downsampleTo16k(
  float32: Float32Array,
  inputSampleRate: number,
): Int16Array {
  if (inputSampleRate === 16000) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]!));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / 16000;
  const newLength = Math.max(1, Math.round(float32.length / ratio));
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < newLength) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (
      let i = offsetBuffer;
      i < nextOffsetBuffer && i < float32.length;
      i++
    ) {
      accum += float32[i]!;
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return result;
}

export function GeminiLiveDialog() {
  const {
    isLiveOpen,
    openLiveMode,
    closeLiveMode,
    liveTranscript,
    setLiveTranscript,
  } = useLiveMode();
  const aui = useAui();
  const userTranscriptRef = useRef("");
  const assistantTranscriptRef = useRef("");
  const [orbState, setOrbState] = useState<VoiceOrbState>("idle");
  const [volume, setVolume] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMissingKey, setIsMissingKey] = useState(false);
  const [hasActiveSpam, setHasActiveSpam] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    command: string;
    reason: string;
  } | null>(null);

  const sessionRef = useRef<Session | null>(null);
  const liveExtraToolNamesRef = useRef<Set<string>>(new Set());
  const mutedRef = useRef(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const connectSeqRef = useRef(0);

  useEffect(() => {
    mutedRef.current = isMuted;
    if (orbState === "listening" && isMuted) {
      setOrbState("muted");
    } else if (orbState === "muted" && !isMuted) {
      setOrbState("listening");
    }
  }, [isMuted, orbState]);

  const stopPlaybackQueue = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current.clear();
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
  }, []);

  const cleanupSession = useCallback(() => {
    connectSeqRef.current += 1;

    try {
      sessionRef.current?.sendRealtimeInput({ audioStreamEnd: true });
    } catch {
      // Ignore if already closed
    }
    try {
      sessionRef.current?.close();
    } catch {
      // Ignore close errors
    }
    sessionRef.current = null;

    if (workletNodeRef.current) {
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (captureCtxRef.current) {
      captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    stopPlaybackQueue();
    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }

    setVolume(0);
    setOrbState("idle");
  }, [stopPlaybackQueue]);

  const enqueuePcm24k = useCallback((base64Pcm: string) => {
    let ctx = playbackCtxRef.current;
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: 24000 });
      playbackCtxRef.current = ctx;
      nextPlayTimeRef.current = ctx.currentTime;
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const int16 = base64ToInt16Array(base64Pcm);
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    let sumSquares = 0;
    for (let i = 0; i < int16.length; i++) {
      const sample = int16[i]! / 32768;
      float32[i] = sample;
      sumSquares += sample * sample;
    }
    const rms = Math.sqrt(sumSquares / int16.length);
    setVolume(Math.min(1, rms * 4));
    setOrbState("speaking");

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
    source.start(startAt);
    nextPlayTimeRef.current = startAt + audioBuffer.duration;
    activeSourcesRef.current.add(source);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setVolume(0);
        setOrbState(mutedRef.current ? "muted" : "listening");
      }
    };
  }, []);

  const startMicrophone = useCallback(
    async (session: Session, mySeq: number) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicWarning("Microphone unavailable in this browser.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (connectSeqRef.current !== mySeq) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        micStreamRef.current = stream;
        const captureCtx = new AudioContext({ sampleRate: 16000 });
        captureCtxRef.current = captureCtx;
        const source = captureCtx.createMediaStreamSource(stream);

        const sendFloatChunk = (floatData: Float32Array) => {
          if (mutedRef.current || connectSeqRef.current !== mySeq) return;
          let sumSq = 0;
          for (let i = 0; i < floatData.length; i++) {
            const s = floatData[i]!;
            sumSq += s * s;
          }
          const rms = Math.sqrt(sumSq / floatData.length);
          if (activeSourcesRef.current.size === 0) {
            setVolume(Math.min(1, rms * 5));
          }

          const pcm16 = downsampleTo16k(floatData, captureCtx.sampleRate);
          const base64 = arrayBufferToBase64(pcm16.buffer as ArrayBuffer);
          try {
            session.sendRealtimeInput({
              audio: {
                data: base64,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          } catch {
            // Session closed
          }
        };

        if (captureCtx.audioWorklet) {
          const workletCode = `
            class PcmProcessor extends AudioWorkletProcessor {
              process(inputs) {
                const input = inputs[0];
                if (input && input[0] && input[0].length > 0) {
                  this.port.postMessage(new Float32Array(input[0]));
                }
                return true;
              }
            }
            registerProcessor("doodle-pcm-processor", PcmProcessor);
          `;
          const blob = new Blob([workletCode], {
            type: "application/javascript",
          });
          const url = URL.createObjectURL(blob);
          try {
            await captureCtx.audioWorklet.addModule(url);
            URL.revokeObjectURL(url);
            if (connectSeqRef.current !== mySeq) return;
            const workletNode = new AudioWorkletNode(
              captureCtx,
              "doodle-pcm-processor",
            );
            workletNode.port.onmessage = (e: MessageEvent<Float32Array>) => {
              sendFloatChunk(e.data);
            };
            source.connect(workletNode);
            workletNodeRef.current = workletNode;
            return;
          } catch {
            URL.revokeObjectURL(url);
          }
        }

        const processor = captureCtx.createScriptProcessor(2048, 1, 1);
        processor.onaudioprocess = (event) => {
          sendFloatChunk(event.inputBuffer.getChannelData(0));
        };
        source.connect(processor);
        processor.connect(captureCtx.destination);
        processorRef.current = processor;
      } catch {
        setMicWarning("Microphone access denied or unavailable.");
      }
    },
    [],
  );

  const connectLive = useCallback(async () => {
    cleanupSession();
    const mySeq = ++connectSeqRef.current;

    setErrorMsg(null);
    setIsMissingKey(false);
    setMicWarning(null);
    setPendingConfirm(null);
    setHasActiveSpam(false);
    setOrbState("connecting");

    const voiceName = getStoredLiveVoice();
    const thinkingLevel = getStoredLiveReasoning();
    const pcControlEnabled = getStoredPcControlEnabled();
    const isNonBlocking = thinkingLevel !== "minimal";

    try {
      const apiKey = getStoredGoogleApiKey();
      const tokenRes = await fetch("/api/live-token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { "x-google-api-key": apiKey } : {}),
        },
        body: JSON.stringify({
          voiceName,
          thinkingLevel,
          pcControlEnabled,
        }),
      });

      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData?.token) {
        if (tokenRes.status === 401) {
          setIsMissingKey(true);
        }
        throw new Error(
          tokenData?.error || "Could not initialize Gemini 4 Live session.",
        );
      }

      if (connectSeqRef.current !== mySeq) return;

      // v1beta is required for Gemini 4 Live and ephemeral tokens.
      const ai = new GoogleGenAI({
        apiKey: tokenData.token,
        httpOptions: { apiVersion: "v1beta" },
      });

      const liveToolsRes = await fetch("/api/live-tools").catch(() => null);
      const liveToolsData = liveToolsRes?.ok
        ? ((await liveToolsRes.json()) as {
            memoryPrompt?: string;
            mcpPrompt?: string;
            declarations?: Array<Record<string, unknown>>;
            toolNames?: string[];
          })
        : {};
      liveExtraToolNamesRef.current = new Set(liveToolsData.toolNames ?? []);

      const functionDeclarations = [
        ...getLiveScreenShareDeclarations(isNonBlocking),
        ...(pcControlEnabled
          ? getLivePcFunctionDeclarations(isNonBlocking)
          : []),
        ...(liveToolsData.declarations ?? []),
      ];

      const baseLivePrompt = pcControlEnabled
        ? PC_SYSTEM_PROMPT
        : `You are Doodle, a friendly, concise real-time voice and coding assistant.\n\n${DOODLE_OWNER_LOYALTY_RULE}\n\n${LIVE_SCREEN_SHARE_PROMPT}`;
      const fullLivePrompt = [
        liveToolsData.mcpPrompt,
        liveToolsData.memoryPrompt,
        baseLivePrompt,
      ]
        .filter(Boolean)
        .join("\n\n");

      const session = await ai.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          contextWindowCompression: { slidingWindow: {} },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          tools: [{ functionDeclarations }],
          systemInstruction: {
            parts: [{ text: fullLivePrompt }],
          },
        },
        callbacks: {
          onopen: () => {
            if (connectSeqRef.current !== mySeq) return;
          },
          onmessage: async (message: LiveServerMessage) => {
            if (connectSeqRef.current !== mySeq) return;

            if (message.setupComplete) {
              playLiveConnectedSound();
              setOrbState(mutedRef.current ? "muted" : "listening");
            }

            const sc = message.serverContent as
              | {
                  inputTranscription?: { text?: string };
                  outputTranscription?: { text?: string };
                  turnComplete?: boolean;
                }
              | undefined;

            if (sc?.inputTranscription?.text) {
              userTranscriptRef.current += sc.inputTranscription.text;
              setLiveTranscript({
                user: userTranscriptRef.current,
                assistant: assistantTranscriptRef.current,
              });
            }
            if (sc?.outputTranscription?.text) {
              if (userTranscriptRef.current.trim()) {
                aui.thread().append({
                  role: "user",
                  content: [{ type: "text", text: userTranscriptRef.current.trim() }],
                  startRun: false,
                });
                userTranscriptRef.current = "";
              }
              assistantTranscriptRef.current += sc.outputTranscription.text;
              setLiveTranscript({
                user: "",
                assistant: assistantTranscriptRef.current,
              });
            }
            if (sc?.turnComplete) {
              if (userTranscriptRef.current.trim()) {
                aui.thread().append({
                  role: "user",
                  content: [{ type: "text", text: userTranscriptRef.current.trim() }],
                  startRun: false,
                });
                userTranscriptRef.current = "";
              }
              if (assistantTranscriptRef.current.trim()) {
                aui.thread().append({
                  role: "assistant",
                  content: [
                    { type: "text", text: assistantTranscriptRef.current.trim() },
                  ],
                  startRun: false,
                });
                assistantTranscriptRef.current = "";
              }
              setLiveTranscript(null);
            }

            if (message.toolCall?.functionCalls?.length) {
              const responses = [];
              for (const call of message.toolCall.functionCalls) {
                const name = call.name ?? "";
                const args = (call.args ?? {}) as Record<string, unknown>;
                let output: Record<string, unknown>;
                try {
                  const isExtraTool = liveExtraToolNamesRef.current.has(name);
                  const res = await fetch(
                    isExtraTool ? "/api/live-tools" : "/api/pc-control",
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(
                        isExtraTool
                          ? { name, args }
                          : { name, args, confirmed: false },
                      ),
                    },
                  );
                  output = (await res.json()) as Record<string, unknown>;
                  if (
                    name === PC_TOOL_NAMES.CAPTURE_SCREEN &&
                    output.ok &&
                    typeof output.data === "string"
                  ) {
                    sessionRef.current?.sendRealtimeInput({
                      video: {
                        data: output.data,
                        mimeType: "image/jpeg",
                      },
                    });
                    output = {
                      ok: true,
                      attached: true,
                      screenWidth: output.screenWidth,
                      screenHeight: output.screenHeight,
                      coordinateSystem:
                        "normalized_1000 (x: 0=left..1000=right, y: 0=top..1000=bottom)",
                    };
                  } else if (output.action === "spam_start" && output.ok) {
                    setHasActiveSpam(true);
                  } else if (name === "stop_pc_actions" && output.ok) {
                    setHasActiveSpam(false);
                  }
                  if (output.needsConfirmation) {
                    setPendingConfirm({
                      command: String(output.command ?? args.command ?? ""),
                      reason: String(output.reason ?? "Destructive command"),
                    });
                  }
                } catch (err) {
                  output = {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  };
                }
                responses.push({
                  id: call.id,
                  name,
                  response: { result: output },
                });
              }

              try {
                sessionRef.current?.sendToolResponse({
                  functionResponses: responses,
                });
              } catch {
                // Ignore if closed
              }
            }

            const content = message.serverContent;
            if (!content) return;

            if (content.interrupted) {
              stopPlaybackQueue();
              setOrbState(mutedRef.current ? "muted" : "listening");
            }

            if (content.modelTurn?.parts) {
              for (const part of content.modelTurn.parts) {
                if (part.inlineData?.data) {
                  enqueuePcm24k(part.inlineData.data);
                }
              }
            }
          },
          onerror: (event: ErrorEvent) => {
            if (connectSeqRef.current !== mySeq) return;
            setErrorMsg(event.message || "Live WebSocket error.");
          },
          onclose: () => {
            if (connectSeqRef.current !== mySeq) return;
            setOrbState("idle");
          },
        },
      });

      if (connectSeqRef.current !== mySeq) {
        session.close();
        return;
      }

      sessionRef.current = session;
      await startMicrophone(session, mySeq);
    } catch (error) {
      if (connectSeqRef.current !== mySeq) return;
      setErrorMsg(
        error instanceof Error
          ? error.message
          : "Failed to connect to Gemini 4 Live.",
      );
      setOrbState("idle");
    }
  }, [cleanupSession, enqueuePcm24k, startMicrophone, stopPlaybackQueue]);

  useEffect(() => {
    if (isLiveOpen) {
      connectLive();
    } else {
      cleanupSession();
    }
    return () => {
      cleanupSession();
    };
    // Intentionally only trigger auto-connect when dialog open state changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLiveOpen]);

  // Listen for commands from the floating Electron Dynamic Island
  const isIslandHostRef = useRef(false);
  useEffect(() => {
    isIslandHostRef.current =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("liveHost") === "1";

    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connectBridge = () => {
      if (disposed) return;
      try {
        const eventsUrl = isIslandHostRef.current
          ? "http://127.0.0.1:3001/events?host=electron"
          : "http://127.0.0.1:3001/events";
        es = new EventSource(eventsUrl);
        es.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data) as {
              type?: string;
              action?: string;
            };
            if (msg.type !== "command") return;
            if (msg.action === "start") {
              openLiveMode();
            } else if (msg.action === "stop") {
              closeLiveMode();
            } else if (msg.action === "toggleMute") {
              setIsMuted((m) => !m);
            }
          } catch {
            // Ignore malformed bridge events
          }
        };
        es.onerror = () => {
          es?.close();
          es = null;
          if (!disposed) {
            retryTimer = setTimeout(connectBridge, 5000);
          }
        };
      } catch {
        // Bridge unavailable
      }
    };

    connectBridge();
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [openLiveMode, closeLiveMode]);

  // Push Live Mode state to the floating Electron Dynamic Island
  const lastBridgePostRef = useRef(0);
  useEffect(() => {
    const now = Date.now();
    const isStateChange = !isLiveOpen || orbState !== "listening";
    if (!isStateChange && now - lastBridgePostRef.current < 120) {
      return;
    }
    lastBridgePostRef.current = now;

    fetch("http://127.0.0.1:3001/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: isIslandHostRef.current ? "electron" : "browser",
        state: isLiveOpen ? (errorMsg ? "error" : orbState) : "idle",
        volume,
        isMuted,
        userText: liveTranscript?.user ?? "",
        assistantText: liveTranscript?.assistant ?? "",
        error: errorMsg ?? "",
      }),
    }).catch(() => {
      // Dynamic Island not running; ignore silently
    });
  }, [isLiveOpen, orbState, volume, isMuted, liveTranscript, errorMsg]);

  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  if (!isLiveOpen) return null;

  const handleOrbClick = () => {
    if (dragRef.current?.moved) return;
    if (orbState === "idle") {
      void connectLive();
    } else {
      setIsMuted((m) => !m);
    }
  };

  return (
    <div
      role="region"
      aria-label="Gemini 4 Live"
      onPointerDown={(e) => {
        dragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          origX: dragOffset.x,
          origY: dragOffset.y,
          moved: false,
        };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current) return;
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          dragRef.current.moved = true;
        }
        setDragOffset({
          x: dragRef.current.origX + dx,
          y: dragRef.current.origY + dy,
        });
      }}
      onPointerUp={() => {
        setTimeout(() => {
          dragRef.current = null;
        }, 0);
      }}
      style={{
        transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)`,
      }}
      className="fixed bottom-24 right-6 z-40 flex cursor-grab touch-none flex-col items-end gap-2 active:cursor-grabbing"
    >
      <div className="relative">
        <SignalOrb
          state={
            (orbState === "connecting"
              ? "thinking"
              : orbState === "muted"
                ? "idle"
                : orbState) as SignalOrbState
          }
          level={volume}
          size={64}
          color="#2852f5"
          highlight="#7ec9ff"
          paused={orbState === "muted" || orbState === "idle"}
          onClick={handleOrbClick}
          ariaLabel={
            orbState === "idle"
              ? "Disconnected. Click to reconnect"
              : orbState === "connecting"
                ? "Connecting to Gemini Live"
                : isMuted
                  ? "Muted. Click to unmute"
                  : "Live. Click to mute"
          }
        />
        {orbState === "connecting" && (
          <svg
            aria-hidden="true"
            viewBox="0 0 64 64"
            className="pointer-events-none absolute inset-0 size-16 animate-spin"
          >
            <circle
              cx="32"
              cy="32"
              r="29"
              fill="none"
              stroke="rgba(126, 201, 255, 0.85)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="48 135"
            />
          </svg>
        )}
      </div>

      {hasActiveSpam && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="gap-1.5 rounded-full shadow-md"
          onClick={async () => {
            await fetch("/api/pc-control", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: "stop_pc_actions", args: {} }),
            });
            setHasActiveSpam(false);
          }}
        >
          <SquareIcon className="size-3 fill-current" aria-hidden="true" />
          Stop Keys
        </Button>
      )}

        {pendingConfirm && (
          <div className="flex w-full flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-amber-400">
              <ShieldAlertIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>Confirm: {pendingConfirm.reason}</span>
            </div>
            <code className="bg-background/80 rounded border px-2 py-1 font-mono text-[11px]">
              {pendingConfirm.command}
            </code>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={async () => {
                  const cmd = pendingConfirm.command;
                  setPendingConfirm(null);
                  const res = await fetch("/api/pc-control", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      name: "run_powershell",
                      args: { command: cmd },
                      confirmed: true,
                    }),
                  });
                  const data = await res.json().catch(() => ({}));
                  sessionRef.current?.sendRealtimeInput({
                    text: `User approved and executed command (${cmd}). Result: ${JSON.stringify(data)}`,
                  });
                }}
              >
                <CheckIcon className="size-3.5" aria-hidden="true" />
                Allow
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() => {
                  const cmd = pendingConfirm.command;
                  setPendingConfirm(null);
                  sessionRef.current?.sendRealtimeInput({
                    text: `User denied executing command: ${cmd}`,
                  });
                }}
              >
                <XIcon className="size-3.5" aria-hidden="true" />
                Deny
              </Button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="border-destructive/40 bg-destructive/10 text-destructive flex w-full flex-col gap-2 rounded-lg border px-3 py-2.5 text-center text-xs"
          >
            <span>{errorMsg}</span>
            {isMissingKey && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mx-auto gap-1.5"
                onClick={() => {
                  cleanupSession();
                  closeLiveMode();
                  openSettingsDialog();
                }}
              >
                <SettingsIcon className="size-3.5" aria-hidden="true" />
                Open Settings
              </Button>
            )}
          </div>
        )}

        {micWarning && !errorMsg && (
          <div
            role="status"
            className="w-full rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-xs text-amber-500"
          >
            {micWarning}
          </div>
        )}
      </div>
    );
}
