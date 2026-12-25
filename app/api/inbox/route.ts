import { NextResponse } from "next/server";
import { sendInboxSmartReply } from "@/lib/discord-bot";
import {
  clearInboxMessages,
  deleteInboxMessage,
  listInboxMessages,
  markAllInboxMessagesRead,
  markInboxMessageRead,
} from "@/lib/discord-inbox";

function buildPayload(messages = listInboxMessages()) {
  const unreadCount = messages.filter((m) => !m.read).length;
  return { messages, unreadCount };
}

export async function GET() {
  return NextResponse.json(buildPayload());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    replyText?: string;
  };

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const replyText =
    typeof body.replyText === "string" ? body.replyText.trim() : "";

  if (!id || !replyText) {
    return NextResponse.json(
      { ok: false, error: "Message id and replyText are required." },
      { status: 400 },
    );
  }

  const item = listInboxMessages().find((m) => m.id === id);
  if (!item) {
    return NextResponse.json(
      { ok: false, error: "Inbox message not found." },
      { status: 404 },
    );
  }

  const result = await sendInboxSmartReply(item, replyText);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error || "Failed to send reply." },
      { status: 500 },
    );
  }

  return NextResponse.json(result);
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: "mark-read" | "mark-unread" | "mark-all-read";
    id?: string;
  };

  if (body.action === "mark-all-read") {
    return NextResponse.json(buildPayload(markAllInboxMessagesRead()));
  }
  if (body.id && (body.action === "mark-read" || body.action === "mark-unread")) {
    const updated = markInboxMessageRead(body.id, body.action === "mark-read");
    return NextResponse.json(buildPayload(updated));
  }

  return NextResponse.json(
    { error: "Invalid inbox update request." },
    { status: 400 },
  );
}

export async function DELETE(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: "clear-all" | "delete";
    id?: string;
  };

  if (body.action === "clear-all") {
    return NextResponse.json(buildPayload(clearInboxMessages()));
  }
  if (body.id) {
    return NextResponse.json(buildPayload(deleteInboxMessage(body.id)));
  }

  return NextResponse.json(
    { error: "Invalid inbox delete request." },
    { status: 400 },
  );
}
