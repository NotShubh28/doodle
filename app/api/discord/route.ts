import { NextResponse } from "next/server";
import {
  ensureDiscordBotAutoStarted,
  getDiscordBotState,
  joinDiscordVoiceChannel,
  leaveDiscordVoiceChannel,
  startDiscordBot,
  stopDiscordBot,
} from "@/lib/discord-bot";
import {
  saveDiscordBotGeminiKey,
  saveDiscordBotGifRepliesEnabled,
  saveDiscordBotGiphyKey,
  saveDiscordBotGoogleSearchEnabled,
  saveDiscordBotGroqKey,
  saveDiscordBotImageGenEnabled,
  saveDiscordBotKaggleImageKey,
  saveDiscordBotKaggleImageUrl,
  saveDiscordBotModel,
  saveDiscordBotOpenAiKey,
} from "@/lib/discord-memory";

export async function GET(req: Request) {
  const apiKey = req.headers.get("x-google-api-key")?.trim();
  const openaiKey = req.headers.get("x-openai-api-key")?.trim();
  const groqKey = req.headers.get("x-groq-api-key")?.trim();
  if (apiKey) saveDiscordBotGeminiKey(apiKey);
  if (openaiKey) saveDiscordBotOpenAiKey(openaiKey);
  if (groqKey) saveDiscordBotGroqKey(groqKey);
  ensureDiscordBotAutoStarted();
  return NextResponse.json(getDiscordBotState());
}

export async function POST(req: Request) {
  const headerKey = req.headers.get("x-google-api-key")?.trim();
  const openaiKey = req.headers.get("x-openai-api-key")?.trim();
  const groqKey = req.headers.get("x-groq-api-key")?.trim();
  if (openaiKey) saveDiscordBotOpenAiKey(openaiKey);
  if (groqKey) saveDiscordBotGroqKey(groqKey);
  const body = (await req.json().catch(() => ({}))) as {
    action?:
      | "connect"
      | "disconnect"
      | "set-model"
      | "set-google-search"
      | "set-gif-replies"
      | "set-giphy-key"
      | "set-image-gen"
      | "set-kaggle-image-url"
      | "set-kaggle-image-key"
      | "join-voice"
      | "leave-voice";
    geminiApiKey?: string;
    giphyApiKey?: string;
    kaggleImageUrl?: string;
    kaggleImageApiKey?: string;
    model?: string;
    googleSearchEnabled?: boolean;
    gifRepliesEnabled?: boolean;
    imageGenEnabled?: boolean;
    guildId?: string;
    channelId?: string;
    selfMute?: boolean;
    selfDeaf?: boolean;
  };
  const apiKey = headerKey || body.geminiApiKey?.trim();

  if (body.action === "join-voice") {
    const result = joinDiscordVoiceChannel(
      body.guildId ?? "",
      body.channelId ?? "",
      { selfMute: body.selfMute, selfDeaf: body.selfDeaf },
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }
  if (body.action === "leave-voice") {
    const result = leaveDiscordVoiceChannel(body.guildId ?? "");
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  if (body.action === "set-model" && body.model) {
    saveDiscordBotModel(body.model);
    return NextResponse.json(getDiscordBotState());
  }
  if (
    body.action === "set-google-search" &&
    typeof body.googleSearchEnabled === "boolean"
  ) {
    saveDiscordBotGoogleSearchEnabled(body.googleSearchEnabled);
    return NextResponse.json(getDiscordBotState());
  }
  if (
    body.action === "set-gif-replies" &&
    typeof body.gifRepliesEnabled === "boolean"
  ) {
    saveDiscordBotGifRepliesEnabled(body.gifRepliesEnabled);
    return NextResponse.json(getDiscordBotState());
  }
  if (
    body.action === "set-giphy-key" &&
    typeof body.giphyApiKey === "string"
  ) {
    saveDiscordBotGiphyKey(body.giphyApiKey);
    return NextResponse.json(getDiscordBotState());
  }
  if (
    body.action === "set-image-gen" &&
    typeof body.imageGenEnabled === "boolean"
  ) {
    saveDiscordBotImageGenEnabled(body.imageGenEnabled);
    return NextResponse.json(getDiscordBotState());
  }
  if (
    body.action === "set-kaggle-image-url" &&
    typeof body.kaggleImageUrl === "string"
  ) {
    saveDiscordBotKaggleImageUrl(body.kaggleImageUrl);
    return NextResponse.json(getDiscordBotState());
  }
  if (
    body.action === "set-kaggle-image-key" &&
    typeof body.kaggleImageApiKey === "string"
  ) {
    saveDiscordBotKaggleImageKey(body.kaggleImageApiKey);
    return NextResponse.json(getDiscordBotState());
  }
  if (body.action === "disconnect") {
    const result = await stopDiscordBot();
    return NextResponse.json(result);
  }
  const result = await startDiscordBot(apiKey);
  return NextResponse.json(result);
}
