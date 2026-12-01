import { resendKey } from "./http";
import { getRepo } from "./db";
import { handleReply } from "./engine";
import type { Invitation } from "./types";

/** INPUT step for replies: fetch a received email from Resend and route it to its invitation. */

const UUID_RE = /reply\+([0-9a-f-]{36})@/i;
const INV_RE = /\[\s*(INV-[A-Za-z0-9_-]+)\s*\]/i;

export const bareEmail = (s: string | undefined | null) => {
  if (!s) return "";
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).trim().toLowerCase();
};

function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|blockquote|li)>/gi, "\n")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface ReceivedEmail {
  id: string;
  from?: string;
  to?: string[];
  subject?: string;
  text?: string | null;
  html?: string | null;
  received_for?: string[];
  message_id?: string;
  headers?: Record<string, string>;
}

async function fetchReceived(id: string): Promise<ReceivedEmail | null> {
  const res = await fetch(`https://api.resend.com/emails/receiving/${id}`, {
    headers: { Authorization: `Bearer ${resendKey()}` },
  });
  if (!res.ok) return null;
  return (await res.json()) as ReceivedEmail;
}

export async function resolveInvitation(toList: string[], subject: string, from: string): Promise<Invitation | null> {
  const repo = getRepo();
  for (const to of toList) {
    const m = to.match(UUID_RE);
    if (m) {
      const inv = await repo.getInvitation(m[1].toLowerCase());
      if (inv) return inv;
    }
  }
  const inviteId = subject.match(INV_RE)?.[1] || null;
  const candidates = await repo.findOpenInvitations(inviteId, from || null);
  if (!candidates.length) return null;
  return candidates.find((c) => c.state !== "final") || candidates[0];
}

/** Process one received email id (idempotent). */
export async function processReceivedEmail(emailId: string, hint?: Partial<ReceivedEmail>) {
  const repo = getRepo();
  if (!(await repo.markInboundSeen(emailId))) return { ok: true, duplicate: true };
  const full = (await fetchReceived(emailId)) || ({ id: emailId, ...hint } as ReceivedEmail);
  const from = bareEmail(full.from || hint?.from);
  const subject = full.subject || hint?.subject || "";
  const to = [...(full.to || hint?.to || []), ...(full.received_for || [])];
  const body = full.text || (full.html ? htmlToText(full.html) : "") || "";

  const inv = await resolveInvitation(to, subject, from);
  if (!inv) return { ok: true, unmatched: true, from, subject };
  const messageId = full.message_id || full.headers?.["message-id"] || full.headers?.["Message-ID"];
  return handleReply(inv.id, body, { from, subject, providerId: emailId, messageId });
}

/** Safety net if the webhook is missed: poll recent received emails. */
export async function pollReceived(limit = 50) {
  if (!resendKey()) return [];
  const res = await fetch(`https://api.resend.com/emails/receiving?limit=${limit}`, {
    headers: { Authorization: `Bearer ${resendKey()}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: ReceivedEmail[] };
  const out = [];
  // oldest first so threads are processed in order
  for (const e of (data.data || []).slice().reverse()) {
    if (!e?.id) continue;
    const created = Date.parse((e as { created_at?: string }).created_at || "");
    if (created && Date.now() - created > 6 * 3600 * 1000) continue; // ignore old mail
    try {
      out.push(await processReceivedEmail(e.id, e));
    } catch (err) {
      out.push({ ok: false, error: (err as Error).message });
    }
  }
  return out;
}
