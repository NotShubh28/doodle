"use client";

import { useCallback, useEffect } from "react";
import { MoonIcon, SunIcon } from "lucide-react";
import { TooltipIconButton } from "@/components/tooltip-icon-button";

const STORAGE_KEY = "color-scheme";

function getSystemDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyTheme(stored: string | null) {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  const valid = stored === "dark" || stored === "light" ? stored : null;
  if (meta) {
    meta.content = valid ?? "light dark";
  }
  const isDark = valid ? valid === "dark" : getSystemDark();
  document.documentElement.classList.toggle("dark", isDark);
}

export function ThemeToggle() {
  useEffect(() => {
    try {
      applyTheme(localStorage.getItem(STORAGE_KEY));
    } catch {
      applyTheme(null);
    }

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onMediaChange = () => {
      try {
        applyTheme(localStorage.getItem(STORAGE_KEY));
      } catch {
        applyTheme(null);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) {
        applyTheme(event.newValue);
      }
    };

    media.addEventListener("change", onMediaChange);
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener("change", onMediaChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const handleToggle = useCallback(() => {
    const currentlyDark = document.documentElement.classList.contains("dark");
    const target = currentlyDark ? "light" : "dark";
    const systemPref = getSystemDark() ? "dark" : "light";

    let nextStored: string | null = target === systemPref ? null : target;
    try {
      if (nextStored === null) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, nextStored);
      }
    } catch {
      nextStored = target;
    }

    applyTheme(nextStored ?? target);
  }, []);

  return (
    <TooltipIconButton
      tooltip="Toggle theme"
      side="bottom"
      onClick={handleToggle}
      aria-label="Toggle color theme"
      className="size-8"
    >
      <SunIcon className="hidden size-4 dark:block" aria-hidden="true" />
      <MoonIcon className="block size-4 dark:hidden" aria-hidden="true" />
      <span className="sr-only dark:hidden">Switch to dark theme</span>
      <span className="sr-only hidden dark:inline">Switch to light theme</span>
    </TooltipIconButton>
  );
}
