import { NextResponse } from "next/server";
import {
  disconnectWhatsApp,
  getWhatsAppState,
  startWhatsAppConnection,
} from "@/lib/whatsapp-client";

export async function GET() {
  return NextResponse.json(getWhatsAppState());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: "connect" | "disconnect";
  };
  if (body.action === "disconnect") {
    const result = await disconnectWhatsApp();
    return NextResponse.json(result);
  }
  const result = await startWhatsAppConnection();
  return NextResponse.json(result);
}
