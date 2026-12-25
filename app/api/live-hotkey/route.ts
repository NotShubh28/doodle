import { NextResponse } from "next/server";
import {
  DEFAULT_LIVE_HOTKEY,
  getLiveHotkey,
  normalizeAccelerator,
  setLiveHotkey,
} from "@/lib/live-hotkey";

export async function GET() {
  const accelerator = getLiveHotkey();
  return NextResponse.json({ accelerator, defaultAccelerator: DEFAULT_LIVE_HOTKEY });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { accelerator?: unknown };
    const normalized = normalizeAccelerator(body?.accelerator);
    if (!normalized) {
      return NextResponse.json(
        { error: "Include a modifier (Ctrl, Alt, Shift) or a function key." },
        { status: 400 },
      );
    }
    const accelerator = await setLiveHotkey(normalized);
    return NextResponse.json({ ok: true, accelerator });
  } catch {
    return NextResponse.json(
      { error: "Failed to save Live Mode hotkey." },
      { status: 500 },
    );
  }
}
