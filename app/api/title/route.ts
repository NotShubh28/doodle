import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const apiKey =
    req.headers.get("x-google-api-key")?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();

  const body = (await req.json().catch(() => ({}))) as { message?: string };
  const message = body.message?.trim() || "";
  if (!message) {
    return NextResponse.json({ title: "New Chat" });
  }

  if (!apiKey) {
    return NextResponse.json({
      title: message.split(/\s+/).slice(0, 4).join(" "),
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `Generate a very short 2 to 4 word title (no quotes, no punctuation) summarizing this message:\n\n${message.slice(0, 500)}`,
    });
    const raw = res.text?.trim().replace(/^["']|["']$/g, "") || "";
    const title = raw.slice(0, 40) || message.slice(0, 30);
    return NextResponse.json({ title });
  } catch {
    return NextResponse.json({
      title: message.split(/\s+/).slice(0, 4).join(" ").slice(0, 36),
    });
  }
}
