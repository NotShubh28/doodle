"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

export type LiveTranscript = {
  user: string;
  assistant: string;
} | null;

type LiveModeContextValue = {
  isLiveOpen: boolean;
  openLiveMode: () => void;
  closeLiveMode: () => void;
  liveTranscript: LiveTranscript;
  setLiveTranscript: (t: LiveTranscript) => void;
};

const LiveModeContext = createContext<LiveModeContextValue | null>(null);

export function LiveModeProvider({ children }: { children: ReactNode }) {
  const [isLiveOpen, setIsLiveOpen] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState<LiveTranscript>(null);

  const openLiveMode = useCallback(() => setIsLiveOpen(true), []);
  const closeLiveMode = useCallback(() => {
    setIsLiveOpen(false);
    setLiveTranscript(null);
  }, []);

  return (
    <LiveModeContext.Provider
      value={{
        isLiveOpen,
        openLiveMode,
        closeLiveMode,
        liveTranscript,
        setLiveTranscript,
      }}
    >
      {children}
    </LiveModeContext.Provider>
  );
}

export function useLiveMode() {
  const ctx = useContext(LiveModeContext);
  if (!ctx) {
    throw new Error("useLiveMode must be used within a LiveModeProvider");
  }
  return ctx;
}

export function useOptionalLiveMode() {
  return useContext(LiveModeContext);
}
