import { getRepo } from "./db";
import { handleReply, handleDeliveryFailure } from "./engine";
import { bareEmail } from "./inbound";

/**
 * Gmail API sender + inbox poller. The app sends as the connected Gmail account (OAuth2 refresh token),
 * so there is no domain verification: any address works, exactly like sending from Gmail yourself.
 * Env: GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN (and optional GMAIL_USER for the From line).
 */

export const gmailConfigured = () => !!(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN);
const clean = (s: string | undefined) => (s || "").trim().replace(/^["']|["']$/g, "");

let cached: { token: string; exp: number } | null = null;
async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clean(process.env.GMAIL_CLIENT_ID),
      client_secret: clean(process.env.GMAIL_CLIENT_SECRET),
      refresh_token: clean(process.env.GMAIL_REFRESH_TOKEN),
      grant_type: "refresh_token",
    }),
  });
  const d = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !d.access_token) throw new Error(`Gmail auth failed: ${d.error || res.status}${d.error_description ? ` (${d.error_description})` : ""}`);
  cached = { token: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
  return cached.token;
}

/** Token check only (sends nothing): returns null if Gmail credentials work, else the reason. */
export async function gmailCheck(): Promise<string | null> {
  if (!gmailConfigured()) return "not configured";
  try { await accessToken(); return null; } catch (e) { return (e as Error).message; }
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
const wrap = (s: string) => (Buffer.from(s).toString("base64").match(/.{1,76}/g) || []).join("\r\n");

export interface GmailSend {
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  inReplyTo?: string;
  references?: string;
  threadId?: string;
}

/** Sends one email. Returns the Gmail message id and thread id. */
export async function sendViaGmail(e: GmailSend): Promise<{ id: string; threadId: string }> {
  const boundary = "gl_" + Math.random().toString(36).slice(2);
  const head = [
    `From: ${e.from}`,
    `To: ${e.to}`,
    `Subject: ${encWord(e.subject)}`,
    "MIME-Version: 1.0",
    ...(e.inReplyTo ? [`In-Reply-To: ${e.inReplyTo}`] : []),
    ...(e.references ? [`References: ${e.references}`] : []),
  ];
  const parts = e.html
    ? [
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(e.text),
        `--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(e.html),
        `--${boundary}--`,
      ]
    : ['Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(e.text)];
  const raw = b64url([...head, ...parts].join("\r\n"));
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
    body: JSON.stringify({ raw, ...(e.threadId ? { threadId: e.threadId } : {}) }),
  });
  const d = (await res.json().catch(() => ({}))) as { id?: string; threadId?: string; error?: { message?: string } };
  if (!res.ok || !d.id) throw new Error(d.error?.message || `Gmail send failed (${res.status})`);
  return { id: d.id, threadId: d.threadId || "" };
}

async function gget<T>(path: string): Promise<T> {
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  if (!res.ok) throw new Error(`Gmail ${path.split("?")[0]} failed (${res.status})`);
  return (await res.json()) as T;
}

interface Part { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] }
const decode = (d?: string) => (d ? Buffer.from(d.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8") : "");
function findText(p: Part | undefined, type: string): string {
  if (!p) return "";
  if (p.mimeType === type && p.body?.data) return decode(p.body.data);
  for (const c of p.parts || []) {
    const t = findText(c, type);
    if (t) return t;
  }
  return "";
}
const htmlToText = (h: string) => h.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();

/** Reads recent mail in the connected inbox: creator replies go to handleReply, bounce notices to handleDeliveryFailure. */
export async function pollGmail(): Promise<unknown[]> {
  if (!gmailConfigured()) return [];
  const repo = getRepo();
  const me = clean(process.env.GMAIL_USER).toLowerCase();
  const out: unknown[] = [];
  const list = await gget<{ messages?: { id: string }[] }>(`messages?maxResults=30&q=${encodeURIComponent("newer_than:2d in:inbox (subject:INV- OR from:mailer-daemon)")}`);
  for (const { id } of (list.messages || []).slice().reverse()) {
    try {
      if (!(await repo.markInboundSeen(`gmail:${id}`))) continue;
      const m = await gget<{ threadId: string; payload: Part }>(`messages/${id}?format=full`);
      const h = (n: string) => m.payload.headers?.find((x) => x.name.toLowerCase() === n)?.value || "";
      const from = bareEmail(h("from"));
      const subject = h("subject");
      const body = findText(m.payload, "text/plain") || htmlToText(findText(m.payload, "text/html"));
      if (!from || (me && from === me)) continue;
      if (/mailer-daemon|postmaster/.test(from)) {
        const inv = (body + " " + subject).match(/\[\s*(INV-[A-Za-z0-9_-]+)\s*\]/i)?.[1];
        const rcpt = body.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g)?.find((a) => a.toLowerCase() !== me && !/mailer-daemon|postmaster/i.test(a));
        if (inv && rcpt) out.push(await handleDeliveryFailure("hard_bounce", rcpt.toLowerCase(), `[${inv}]`, "the mailbox does not exist or rejected the email"));
        continue;
      }
      const inviteId = subject.match(/\[\s*(INV-[A-Za-z0-9_-]+)\s*\]/i)?.[1] || null;
      const candidates = await repo.findOpenInvitations(inviteId, from);
      const inv = candidates.find((c) => c.state !== "final") || candidates[0];
      if (!inv) { out.push({ unmatched: true, from, subject }); continue; }
      out.push(await handleReply(inv.id, body, { from, subject, providerId: `gmail:${id}`, messageId: h("message-id") }));
    } catch (err) {
      out.push({ ok: false, error: (err as Error).message });
    }
  }
  return out;
}
