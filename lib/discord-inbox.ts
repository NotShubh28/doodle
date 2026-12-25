import crypto from "node:crypto";
import { readJsonStore, writeJsonStore } from "@/lib/doodle-store";

const INBOX_STORE_FILE = "discord-inbox.json";
const MAX_INBOX_ITEMS = 200;

export interface InboxMessage {
  id: string;
  senderName: string;
  senderHandle: string;
  senderId: string;
  guildId?: string;
  guildName: string;
  channelId: string;
  sourceMessageId: string;
  isDm: boolean;
  summary: string;
  originalMessage: string;
  smartReplies?: string[];
  createdAt: string;
  read: boolean;
}

export function listInboxMessages(): InboxMessage[] {
  const items = readJsonStore<InboxMessage[]>(INBOX_STORE_FILE, []);
  return Array.isArray(items) ? items : [];
}

export function getUnreadInboxCount(): number {
  return listInboxMessages().filter((m) => !m.read).length;
}

export function addInboxMessage(
  input: Omit<InboxMessage, "id" | "createdAt" | "read">,
): InboxMessage {
  const current = listInboxMessages();
  const item: InboxMessage = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    read: false,
  };
  const updated = [item, ...current].slice(0, MAX_INBOX_ITEMS);
  writeJsonStore(INBOX_STORE_FILE, updated);
  return item;
}

export function markInboxMessageRead(id: string, read = true): InboxMessage[] {
  const current = listInboxMessages();
  const updated = current.map((item) =>
    item.id === id ? { ...item, read } : item,
  );
  writeJsonStore(INBOX_STORE_FILE, updated);
  return updated;
}

export function markAllInboxMessagesRead(): InboxMessage[] {
  const current = listInboxMessages();
  const updated = current.map((item) => ({ ...item, read: true }));
  writeJsonStore(INBOX_STORE_FILE, updated);
  return updated;
}

export function deleteInboxMessage(id: string): InboxMessage[] {
  const current = listInboxMessages();
  const updated = current.filter((item) => item.id !== id);
  writeJsonStore(INBOX_STORE_FILE, updated);
  return updated;
}

export function clearInboxMessages(): InboxMessage[] {
  writeJsonStore<InboxMessage[]>(INBOX_STORE_FILE, []);
  return [];
}

export function getRecentInboxDeliveriesForChannel(
  channelId: string,
  senderId?: string,
  limit = 3,
): InboxMessage[] {
  return listInboxMessages()
    .filter(
      (item) =>
        item.channelId === channelId &&
        (!senderId || item.senderId === senderId),
    )
    .slice(0, limit);
}
