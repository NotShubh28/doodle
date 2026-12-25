import { NextResponse } from "next/server";
import { getStartupEnabled, setStartupEnabled } from "@/lib/startup";

export async function GET() {
  const enabled = await getStartupEnabled();
  return NextResponse.json({ enabled });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { enabled?: unknown };
    if (typeof body?.enabled !== "boolean") {
      return NextResponse.json(
        { error: "Missing boolean 'enabled' field." },
        { status: 400 },
      );
    }
    const enabled = await setStartupEnabled(body.enabled);
    return NextResponse.json({ ok: true, enabled });
  } catch {
    return NextResponse.json(
      { error: "Failed to update startup setting." },
      { status: 500 },
    );
  }
}
