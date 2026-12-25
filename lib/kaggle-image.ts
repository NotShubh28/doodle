import {
  getDiscordBotKaggleImageKey,
  getDiscordBotKaggleImageUrl,
} from "@/lib/discord-memory";

export interface KaggleImageGenerateParams {
  prompt: string;
  inputImageBase64?: string;
  inputImageMimeType?: string;
  strength?: number;
  steps?: number;
  guidanceScale?: number;
}

export interface KaggleImageGenerateResult {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

export function normalizeKaggleImageBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, "");
}

/**
 * Generates or edits an image via a Kaggle Notebook GPU backend running a
 * GGUF diffusion server exposed over a tunnel (e.g., Cloudflare Tunnel).
 */
export async function generateKaggleImage(
  params: KaggleImageGenerateParams,
): Promise<KaggleImageGenerateResult> {
  const baseUrl = normalizeKaggleImageBaseUrl(getDiscordBotKaggleImageUrl());
  if (!baseUrl) {
    throw new Error(
      "Kaggle Image URL is not configured. Paste your Kaggle tunnel URL in MCP -> Discord -> Kaggle Image URL.",
    );
  }

  const apiKey = getDiscordBotKaggleImageKey();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const body: Record<string, unknown> = {
    prompt: params.prompt.trim(),
    steps: params.steps ?? 24,
    guidance_scale: params.guidanceScale ?? 3.5,
  };

  if (params.inputImageBase64) {
    body.image_base64 = params.inputImageBase64;
    if (params.inputImageMimeType) {
      body.image_mime_type = params.inputImageMimeType;
    }
    body.strength = params.strength ?? 0.72;
  }

  const res = await fetch(`${baseUrl}/generate`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Kaggle image server error (${res.status}): ${errText.slice(0, 240) || res.statusText}`,
    );
  }

  const contentType = res.headers.get("content-type")?.toLowerCase() || "";

  if (contentType.startsWith("image/")) {
    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0) {
      throw new Error("Kaggle image server returned an empty image.");
    }
    const ext = contentType.includes("jpeg") || contentType.includes("jpg")
      ? "jpg"
      : contentType.includes("webp")
        ? "webp"
        : "png";
    return {
      buffer,
      mimeType: contentType.split(";")[0] || "image/png",
      filename: `doodle-image.${ext}`,
    };
  }

  const json = (await res.json()) as {
    image_base64?: string;
    mime_type?: string;
    error?: string;
  };

  if (json.error) {
    throw new Error(json.error);
  }

  if (!json.image_base64) {
    throw new Error("Kaggle image server did not return image_base64.");
  }

  const cleanBase64 = json.image_base64.replace(/^data:[^;]+;base64,/, "");
  const buffer = Buffer.from(cleanBase64, "base64");
  const mimeType = json.mime_type || "image/png";
  const ext = mimeType.includes("jpeg") || mimeType.includes("jpg")
    ? "jpg"
    : mimeType.includes("webp")
      ? "webp"
      : "png";

  return {
    buffer,
    mimeType,
    filename: `doodle-image.${ext}`,
  };
}

/**
 * Downloads a Discord image attachment and encodes it as base64 so it can be
 * passed as an existing asset for image-to-image / editing requests.
 */
export async function fetchImageAttachmentAsBase64(
  url: string,
): Promise<{ base64: string; mimeType: string }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) {
    throw new Error(`Failed to download attached image (${res.status}).`);
  }
  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  if (buffer.length === 0) {
    throw new Error("Attached image is empty.");
  }
  if (buffer.length > 12 * 1024 * 1024) {
    throw new Error("Attached image is too large (max 12 MB).");
  }
  const contentType = res.headers.get("content-type")?.split(";")[0]?.trim();
  const mimeType =
    contentType && contentType.startsWith("image/")
      ? contentType
      : "image/png";
  return {
    base64: buffer.toString("base64"),
    mimeType,
  };
}
