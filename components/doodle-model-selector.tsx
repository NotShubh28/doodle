"use client";

import { useEffect, useState } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import {
  ModelSelector,
  ModelSelectorContent,
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorInput,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorLogo,
  ModelSelectorName,
  ModelSelectorSeparator,
  ModelSelectorTrigger,
} from "@/components/ai-elements/model-selector";
import { type ModelOption } from "@/components/model-selector.aui";
import { Button } from "@/components/ui/button";
import {
  API_KEY_CHANGED_EVENT,
  getStoredGoogleApiKey,
  getStoredGroqApiKey,
  getStoredOpenAiApiKey,
} from "@/lib/api-key-storage";
import { cn } from "@/lib/utils";

export type ModelProviderId = "google" | "openai" | "groq" | "colab";

export type DoodleModelOption = ModelOption & {
  provider: ModelProviderId;
};

const PROVIDER_META: Record<
  ModelProviderId,
  { label: string; logo: string }
> = {
  google: { label: "Google", logo: "google" },
  openai: { label: "OpenAI", logo: "openai" },
  groq: { label: "Groq", logo: "groq" },
  colab: { label: "Google Colab", logo: "google" },
};

const PROVIDER_ORDER: ModelProviderId[] = ["google", "openai", "groq", "colab"];

const REASONING_EFFORTS = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Med" },
  { id: "high", label: "High" },
] as const;

export const DOODLE_CURATED_MODELS: DoodleModelOption[] = [
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "google",
    description: "Fast, balanced agentic & multimodal (1M)",
    keywords: ["gemini", "google", "hydrogen", "balanced"],
    efforts: true,
  },
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    provider: "google",
    description: "Frontier intelligence, fast completion (1M)",
    keywords: ["gemini", "google", "neon", "pro"],
    efforts: true,
  },
  {
    id: "gemini-4-carbon",
    name: "Gemini 4 Carbon",
    provider: "google",
    description: "Strongest frontier reasoning & coding (1M)",
    keywords: ["gemini", "google", "carbon", "reasoning"],
    efforts: true,
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    provider: "google",
    description: "Fastest, lowest-cost 1M context",
    keywords: ["gemini", "google", "flash", "lite"],
  },
  {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash-Lite",
    provider: "google",
    description: "Ultra-fast lightweight tasks",
    keywords: ["gemini", "google", "flash", "lite"],
  },
  {
    id: "gpt-6-luna",
    name: "GPT-6 Luna",
    provider: "openai",
    description: "OpenAI flagship reasoning",
    keywords: ["openai", "gpt", "luna"],
    efforts: true,
  },
  {
    id: "gemini-4-live",
    name: "Gemini 4 Live",
    provider: "google",
    description: "Real-time voice & multimodal",
    keywords: ["gemini", "live", "voice"],
  },
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "openai",
    description: "OpenAI multimodal model",
    keywords: ["openai", "gpt"],
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o mini",
    provider: "openai",
    description: "OpenAI fast & lightweight",
    keywords: ["openai", "gpt", "mini"],
  },
  {
    id: "groq:llama-3.3-70b-versatile",
    name: "Groq · Llama 3.3 70B",
    provider: "groq",
    description: "Groq ultra-fast open model",
    keywords: ["groq", "llama", "meta", "fast"],
  },
  {
    id: "groq:openai/gpt-oss-120b",
    name: "Groq · GPT-OSS 120B",
    provider: "groq",
    description: "Groq fast open-weight reasoning",
    keywords: ["groq", "gpt", "oss", "120b", "fast"],
  },
];

function inferProviderFromId(id: string): ModelProviderId {
  if (id === "colab" || id.startsWith("colab:")) return "colab";
  if (id.startsWith("groq:")) return "groq";
  if (id.startsWith("gemini-") || id.startsWith("gemma-")) return "google";
  return "openai";
}

export interface DoodleModelSelectorProps {
  value: string;
  onValueChange: (modelId: string) => void;
  effort?: string;
  onEffortChange?: (effort: string) => void;
  excludeLive?: boolean;
  includeColabAuto?: boolean;
  triggerVariant?: "ghost" | "outline";
  triggerClassName?: string;
  disabled?: boolean;
}

export function DoodleModelSelector({
  value,
  onValueChange,
  effort,
  onEffortChange,
  excludeLive = false,
  includeColabAuto = false,
  triggerVariant = "ghost",
  triggerClassName,
  disabled = false,
}: DoodleModelSelectorProps) {
  const [models, setModels] = useState<DoodleModelOption[]>(() =>
    excludeLive
      ? DOODLE_CURATED_MODELS.filter((m) => m.id !== "gemini-4-live")
      : DOODLE_CURATED_MODELS,
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadModels = async () => {
      const baseModels: DoodleModelOption[] = [
        ...(excludeLive
          ? DOODLE_CURATED_MODELS.filter((m) => m.id !== "gemini-4-live")
          : DOODLE_CURATED_MODELS),
        ...(includeColabAuto
          ? [
              {
                id: "colab",
                name: "Google Colab (GGUF Auto)",
                provider: "colab" as const,
                description: "Auto-select active Colab GGUF model",
                keywords: ["colab", "google colab", "gguf", "auto", "local"],
              },
            ]
          : []),
      ];

      try {
        const googleKey = getStoredGoogleApiKey();
        const openaiKey = getStoredOpenAiApiKey();
        const groqKey = getStoredGroqApiKey();
        const headers: Record<string, string> = {};
        if (googleKey) headers["x-google-api-key"] = googleKey;
        if (openaiKey) headers["x-openai-api-key"] = openaiKey;
        if (groqKey) headers["x-groq-api-key"] = groqKey;

        const res = await fetch("/api/models", {
          headers: Object.keys(headers).length > 0 ? headers : undefined,
        });
        if (!res.ok || cancelled) {
          if (!cancelled) setModels(baseModels);
          return;
        }

        const data = (await res.json()) as {
          models?: Array<{
            id: string;
            name: string;
            provider: ModelProviderId;
            description?: string;
            efforts?: boolean;
          }>;
        };
        if (!data.models || cancelled) {
          if (!cancelled) setModels(baseModels);
          return;
        }

        const existingIds = new Set(baseModels.map((m) => m.id));
        const extra: DoodleModelOption[] = [];
        for (const item of data.models) {
          if (excludeLive && item.id === "gemini-4-live") continue;
          if (existingIds.has(item.id)) continue;
          existingIds.add(item.id);
          const providerKeywords =
            item.provider === "colab"
              ? ["colab", "google colab", "gguf", "local"]
              : item.provider === "groq"
                ? ["groq", "fast", "llama"]
                : item.provider === "openai"
                  ? ["openai", "gpt"]
                  : ["google", "gemini"];
          extra.push({
            id: item.id,
            name: item.name,
            provider: item.provider,
            description: item.description,
            keywords: [...providerKeywords, item.id],
            ...(item.efforts ? { efforts: true } : {}),
          });
        }
        if (!cancelled) {
          setModels([...baseModels, ...extra]);
        }
      } catch {
        if (!cancelled) {
          setModels(baseModels);
        }
      }
    };

    void loadModels();
    const onKeyChanged = () => {
      void loadModels();
    };
    window.addEventListener(API_KEY_CHANGED_EVENT, onKeyChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(API_KEY_CHANGED_EVENT, onKeyChanged);
    };
  }, [excludeLive, includeColabAuto]);

  const selectedModel = models.find((m) => m.id === value);
  const selectedProvider =
    selectedModel?.provider ?? inferProviderFromId(value);
  const selectedLabel = selectedModel?.name ?? value;

  const groupedModels = PROVIDER_ORDER.map((provider) => ({
    provider,
    label: PROVIDER_META[provider].label,
    items: models.filter((m) => m.provider === provider),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="flex items-center gap-1">
      <ModelSelector open={open} onOpenChange={setOpen}>
        <ModelSelectorTrigger
          render={
            <Button
              type="button"
              variant={triggerVariant}
              size="sm"
              disabled={disabled}
              className={cn(
                "h-7 gap-1.5 px-2 text-xs font-medium",
                triggerClassName,
              )}
            >
              <ModelSelectorLogo
                provider={PROVIDER_META[selectedProvider].logo}
              />
              <span className="max-w-[180px] truncate">{selectedLabel}</span>
              <ChevronDownIcon className="text-muted-foreground ml-auto size-3 shrink-0 opacity-70" />
            </Button>
          }
        />
        <ModelSelectorContent title="Select Model" className="sm:max-w-md">
          <ModelSelectorInput placeholder="Search models..." />
          <ModelSelectorList>
            <ModelSelectorEmpty>No models found.</ModelSelectorEmpty>
            {groupedModels.map((group, idx) => (
              <div key={group.provider}>
                {idx > 0 && <ModelSelectorSeparator />}
                <ModelSelectorGroup heading={group.label}>
                  {group.items.map((item) => (
                    <ModelSelectorItem
                      key={item.id}
                      value={`${item.name} ${item.id} ${(item.keywords ?? []).join(" ")}`}
                      onSelect={() => {
                        onValueChange(item.id);
                        setOpen(false);
                      }}
                      className="gap-2 py-2"
                    >
                      <ModelSelectorLogo
                        provider={PROVIDER_META[item.provider].logo}
                      />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <ModelSelectorName className="text-xs font-medium">
                          {item.name}
                        </ModelSelectorName>
                        {item.description && (
                          <span className="text-muted-foreground truncate text-[11px]">
                            {item.description}
                          </span>
                        )}
                      </div>
                      {value === item.id && (
                        <CheckIcon className="text-primary size-3.5 shrink-0" />
                      )}
                    </ModelSelectorItem>
                  ))}
                </ModelSelectorGroup>
              </div>
            ))}
          </ModelSelectorList>
        </ModelSelectorContent>
      </ModelSelector>

      {selectedModel?.efforts &&
        effort !== undefined &&
        onEffortChange !== undefined && (
          <div
            className="bg-muted/60 hidden items-center rounded-md border p-0.5 sm:flex"
            role="group"
            aria-label="Reasoning effort"
          >
            {REASONING_EFFORTS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onEffortChange(item.id)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  effort === item.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
    </div>
  );
}
