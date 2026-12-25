import { NextResponse } from "next/server";

export async function GET() {
  const hasServerGeminiKey = Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim(),
  );
  const hasServerOpenAiKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasServerGroqKey = Boolean(process.env.GROQ_API_KEY?.trim());

  return NextResponse.json({
    hasServerGeminiKey,
    hasServerOpenAiKey,
    hasServerGroqKey,
  });
}
