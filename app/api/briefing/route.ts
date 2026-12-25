import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { generateColabChatCompletion, readColabConfig } from "@/lib/colab-config";
import { getDiscordBotGeminiKey } from "@/lib/discord-memory";
import {
  clearActivityLog,
  getPendingBriefing,
  markBriefingSeen,
} from "@/lib/doodle-activity";

async function generateAiBriefingSummary(
  data: ReturnType<typeof getPendingBriefing>,
  headerGeminiKey?: string,
): Promise<string | null> {
  if (data.unreadCount === 0) return null;

  const lines: string[] = [];
  if (data.errors.length > 0) {
    lines.push(
      `ERRORS (${data.errors.length}):`,
      ...data.errors
        .slice(0, 10)
        .map((e) => `- [${e.source}] ${e.message || "Unknown error"}`),
    );
  }
  if (data.fallbacks.length > 0) {
    lines.push(
      `MODEL SWITCHES / FALLBACKS (${data.fallbacks.length}):`,
      ...data.fallbacks
        .slice(0, 10)
        .map(
          (f) =>
            `- Switched ${f.primaryModel} -> ${f.fallbackModel} (${f.locationLabel || f.source}): ${f.reason}`,
        ),
    );
  }
  if (data.chats.length > 0) {
    lines.push(
      `DISCORD CHATS (${data.chats.length}):`,
      ...data.chats
        .slice(0, 25)
        .map(
          (c) =>
            `- [${c.locationLabel}] ${c.senderName}: "${c.userMessage}" -> Doodle (${c.modelUsed}): "${c.botReply}"`,
        ),
    );
  }

  const prompt = `You are Doodle, the user's personal AI assistant. The user was AFK and just returned to the app.
Write a short, friendly, executive "While you were away" briefing (3-5 concise bullet points) summarizing:
1. Any errors or automatic model fallbacks (be transparent if anything broke or switched).
2. Who messaged on Discord DMs or servers and what was discussed.

Activity log:
${lines.join("\n")}`;

  const apiKey = headerGeminiKey?.trim() || getDiscordBotGeminiKey();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: prompt,
      });
      if (res.text?.trim()) return res.text.trim();
    } catch {
      // Fall through to Colab if Gemini fails
    }
  }

  const colab = readColabConfig();
  if (colab.enabled && colab.baseUrl) {
    try {
      return await generateColabChatCompletion({
        systemInstruction:
          "You are Doodle, a concise and helpful personal AI assistant.",
        userPrompt: prompt,
      });
    } catch {
      // Ignore AI summary errors; raw structured briefing is still returned
    }
  }

  return null;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const wantAi = url.searchParams.get("ai") === "1";
  const data = getPendingBriefing();

  const aiSummary = wantAi
    ? await generateAiBriefingSummary(
        data,
        req.headers.get("x-google-api-key") ?? undefined,
      )
    : null;

  return NextResponse.json({
    ...data,
    aiSummary,
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: "dismiss" | "clear";
  };

  if (body.action === "clear") {
    clearActivityLog();
  } else {
    markBriefingSeen();
  }

  return NextResponse.json({ ok: true });
}
