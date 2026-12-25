import fs from "node:fs";
import path from "node:path";
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";

export type WhatsAppStatus = "disconnected" | "connecting" | "qr" | "connected";

interface CachedMessage {
  id: string;
  chatId: string;
  sender: string;
  text: string;
  timestamp: number;
  fromMe: boolean;
}

const globalForWa = globalThis as unknown as {
  __doodleWa?: {
    sock: WASocket | null;
    status: WhatsAppStatus;
    qrDataUrl: string | null;
    reconnectAttempts: number;
    messages: Map<string, CachedMessage[]>;
    chatNames: Map<string, string>;
  };
};

const state = (globalForWa.__doodleWa ??= {
  sock: null,
  status: "disconnected",
  qrDataUrl: null,
  reconnectAttempts: 0,
  messages: new Map(),
  chatNames: new Map(),
});

function extractText(msg: WAMessage): string {
  const m = msg.message;
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ""
  );
}

function recordMessage(msg: WAMessage) {
  const chatId = msg.key.remoteJid;
  if (!chatId) return;
  const text = extractText(msg);
  if (!text) return;
  const list = state.messages.get(chatId) ?? [];
  const id = msg.key.id ?? `${Date.now()}`;
  if (list.some((x: CachedMessage) => x.id === id)) return;
  list.push({
    id,
    chatId,
    sender: msg.pushName || (msg.key.fromMe ? "Me" : chatId.split("@")[0]!),
    text,
    timestamp: Number(msg.messageTimestamp ?? Math.floor(Date.now() / 1000)),
    fromMe: Boolean(msg.key.fromMe),
  });
  if (list.length > 50) list.splice(0, list.length - 50);
  state.messages.set(chatId, list);
  if (msg.pushName && !msg.key.fromMe && !state.chatNames.has(chatId)) {
    state.chatNames.set(chatId, msg.pushName);
  }
}

export function getWhatsAppState() {
  return {
    status: state.status,
    qrDataUrl: state.qrDataUrl,
  };
}

export async function startWhatsAppConnection() {
  if (state.status === "connected" || state.status === "connecting") {
    return getWhatsAppState();
  }
  state.status = "connecting";
  state.qrDataUrl = null;

  const authDir = path.join(process.cwd(), ".doodle", "whatsapp-auth");
  const { state: authState, saveCreds } = await useMultiFileAuthState(authDir);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: authState,
    printQRInTerminal: false,
  });
  state.sock = sock;

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      state.status = "qr";
      state.reconnectAttempts = 0;
      state.qrDataUrl = await QRCode.toDataURL(qr, { width: 240, margin: 1 });
    }
    if (connection === "open") {
      state.status = "connected";
      state.reconnectAttempts = 0;
      state.qrDataUrl = null;
    } else if (connection === "close") {
      const code = (lastDisconnect?.error as { output?: { statusCode?: number } })
        ?.output?.statusCode;
      state.sock = null;
      state.qrDataUrl = null;
      if (code === DisconnectReason.loggedOut || state.reconnectAttempts >= 3) {
        state.status = "disconnected";
        state.reconnectAttempts = 0;
        try {
          fs.rmSync(authDir, { recursive: true, force: true });
        } catch {}
      } else {
        // Baileys requires an automatic reconnect after QR scan (515 restartRequired)
        state.reconnectAttempts += 1;
        state.status = "disconnected";
        setTimeout(() => {
          void startWhatsAppConnection();
        }, 1000);
      }
    }
  });

  sock.ev.on("messages.upsert", ({ messages }) => {
    for (const msg of messages) recordMessage(msg);
  });

  sock.ev.on("messaging-history.set", ({ chats, messages }) => {
    for (const c of chats) {
      if (c.id && c.name) state.chatNames.set(c.id, c.name);
    }
    for (const msg of messages) recordMessage(msg);
  });

  return getWhatsAppState();
}

export async function disconnectWhatsApp() {
  if (state.sock) {
    try {
      await state.sock.logout();
    } catch {}
    state.sock = null;
  }
  state.status = "disconnected";
  state.reconnectAttempts = 0;
  state.qrDataUrl = null;
  const authDir = path.join(process.cwd(), ".doodle", "whatsapp-auth");
  try {
    fs.rmSync(authDir, { recursive: true, force: true });
  } catch {}
  return getWhatsAppState();
}

export function listWhatsAppChats(limit = 20) {
  const chats: Array<{
    chatId: string;
    name: string;
    lastMessage?: string;
    lastTimestamp?: number;
  }> = [];

  for (const [chatId, msgs] of state.messages.entries()) {
    const last = msgs[msgs.length - 1];
    chats.push({
      chatId,
      name: state.chatNames.get(chatId) || chatId.split("@")[0] || chatId,
      lastMessage: last?.text,
      lastTimestamp: last?.timestamp,
    });
  }
  chats.sort((a, b) => (b.lastTimestamp ?? 0) - (a.lastTimestamp ?? 0));
  return chats.slice(0, limit);
}

export function readWhatsAppMessages(chatId: string, limit = 20) {
  const msgs = state.messages.get(chatId) ?? [];
  return msgs.slice(-limit);
}

export async function sendWhatsAppMessage(chatId: string, text: string) {
  if (!state.sock || state.status !== "connected") {
    throw new Error("WhatsApp is not connected. Pair via QR code in MCP settings.");
  }
  const jid = chatId.includes("@") ? chatId : `${chatId.replace(/\D/g, "")}@s.whatsapp.net`;
  await state.sock.sendMessage(jid, { text });
  return { ok: true, chatId: jid };
}
