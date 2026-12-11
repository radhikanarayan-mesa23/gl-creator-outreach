import { getRepo, dbUrl } from "./db";
import { gmailCheck, gmailConfigured } from "./gmail";
import { GEMINI_MODEL } from "./ai";
import { resendKey } from "./http";
import { timers } from "./engine";

export type Level = "ok" | "warn" | "bad" | "off";
export interface Check { key: string; label: string; level: Level; value: string; detail: string }

const smtpOn = () => !!(process.env.SMTP_USER && process.env.SMTP_PASS);
const brevoOn = () => !!process.env.BREVO_API_KEY;

/** Is each moving part of the system working? Sends nothing. */
export async function systemChecks(): Promise<Check[]> {
  const out: Check[] = [];

  // Email sending: first working provider in the chain wins.
  const gmailErr = gmailConfigured() ? await gmailCheck() : "not configured";
  const backups = [smtpOn() && "Brevo SMTP", brevoOn() && "Brevo API", resendKey() && "Resend"].filter(Boolean) as string[];
  if (gmailConfigured() && !gmailErr) {
    out.push({ key: "send", label: "Sending email", level: "ok", value: "Gmail API", detail: `Sends as ${process.env.GMAIL_USER || "the connected Gmail"} to any address.${backups.length ? ` Backup: ${backups.join(", ")}.` : ""}` });
  } else if (backups.length) {
    out.push({ key: "send", label: "Sending email", level: "warn", value: backups[0], detail: gmailConfigured() ? `Gmail is failing (${gmailErr}), so emails go through ${backups[0]}.` : `Gmail isn't connected, so emails go through ${backups[0]}.` });
  } else {
    out.push({ key: "send", label: "Sending email", level: "bad", value: "No provider", detail: "No email provider is configured. Emails are only logged, not sent." });
  }

  // Replies
  const inbound = process.env.INBOUND_DOMAIN;
  if (gmailConfigured() && !gmailErr) {
    out.push({ key: "reply", label: "Reading replies", level: "ok", value: "Gmail inbox", detail: "Checked whenever the dashboard is open or Refresh now is pressed." });
  } else if (inbound && resendKey()) {
    out.push({ key: "reply", label: "Reading replies", level: "ok", value: "Resend inbound", detail: `Instant, via ${inbound}.` });
  } else {
    out.push({ key: "reply", label: "Reading replies", level: "bad", value: "Not set up", detail: "No way to receive creator replies." });
  }

  // AI
  out.push(
    process.env.GEMINI_API_KEY
      ? { key: "ai", label: "Reading intent (AI)", level: "ok", value: `Gemini · ${GEMINI_MODEL()}`, detail: "AI only reads the reply. Fixed rules decide what happens." }
      : process.env.OPENROUTER_API_KEY
        ? { key: "ai", label: "Reading intent (AI)", level: "ok", value: "OpenRouter", detail: "AI only reads the reply. Fixed rules decide." }
        : { key: "ai", label: "Reading intent (AI)", level: "warn", value: "Rule-based", detail: "No AI key. Simple keyword rules are used instead." }
  );

  // Database
  out.push(
    dbUrl()
      ? { key: "db", label: "Database", level: "ok", value: "Neon Postgres", detail: "Campaigns, invitations and every message are stored." }
      : { key: "db", label: "Database", level: "warn", value: "In memory", detail: "Data disappears when the server restarts." }
  );

  const t = timers();
  out.push({ key: "timers", label: "Reminders", level: "ok", value: `${t.reminderAfter} min`, detail: `One reminder after ${t.reminderAfter} min, then a final wait of ${t.finalWait} min. Campaign closes after ${t.campaignDeadline} min.` });
  return out;
}

export interface Overview {
  totals: { campaigns: number; invitations: number; CONFIRMED: number; DECLINED: number; ESCALATED: number; NO_RESPONSE: number; PENDING: number };
  emails: { sent: number; failed: number; bounced: number; replies: number };
  campaigns: { id: string; created_at: string; name: string; file: string | null; status: string; total: number; settled: number; confirmed: number; declined: number; escalated: number; unreplied: number; pending: number }[];
  attention: { when: string; campaign_id: string; invite: string; creator: string; to: string; what: string; detail: string }[];
}

/** Numbers across the most recent campaigns. */
export async function overview(limit = 10): Promise<Overview> {
  const repo = getRepo();
  const camps = (await repo.listCampaigns(limit * 3)).filter((c) => c.status !== "rejected").slice(0, limit);
  const o: Overview = {
    totals: { campaigns: camps.length, invitations: 0, CONFIRMED: 0, DECLINED: 0, ESCALATED: 0, NO_RESPONSE: 0, PENDING: 0 },
    emails: { sent: 0, failed: 0, bounced: 0, replies: 0 },
    campaigns: [],
    attention: [],
  };
  await Promise.all(
    camps.map(async (c) => {
      const [invs, msgs] = await Promise.all([repo.listInvitations(c.id), repo.listMessages(c.id)]);
      const byId = new Map(invs.map((i) => [i.id, i]));
      const row = { id: c.id, created_at: new Date(c.created_at as unknown as string).toISOString(), name: invs[0]?.campaign_name || c.file_name || "Campaign", file: c.file_name, status: c.status, total: invs.length, settled: 0, confirmed: 0, declined: 0, escalated: 0, unreplied: 0, pending: 0 };
      for (const i of invs) {
        o.totals.invitations++;
        const s = i.state === "final" ? i.status || "NO_RESPONSE" : "PENDING";
        if (s in o.totals) (o.totals as unknown as Record<string, number>)[s]++;
        if (s === "PENDING") row.pending++; else row.settled++;
        if (s === "CONFIRMED") row.confirmed++; else if (s === "DECLINED") row.declined++; else if (s === "ESCALATED") row.escalated++; else if (s === "NO_RESPONSE") row.unreplied++;
      }
      for (const m of msgs) {
        const inv = m.invitation_id ? byId.get(m.invitation_id) : undefined;
        if (m.direction === "in" && m.kind === "reply") o.emails.replies++;
        if (m.direction === "in" && m.kind === "bounce") {
          o.emails.bounced++;
          o.attention.push({ when: new Date(m.created_at as unknown as string).toISOString(), campaign_id: c.id, invite: inv?.invite_id || "-", creator: inv?.creator_name || "-", to: m.from_email || "-", what: "Bounced", detail: m.body || "The email could not be delivered." });
        } else if (m.direction === "out" && m.delivery?.startsWith("sent") && m.invitation_id && ["offer", "reminder", "clarify", "counter", "confirm", "decline", "holding"].includes(m.kind)) o.emails.sent++;
        else if (m.direction === "out" && m.delivery?.startsWith("failed")) {
          o.emails.failed++;
          o.attention.push({ when: new Date(m.created_at as unknown as string).toISOString(), campaign_id: c.id, invite: inv?.invite_id || "-", creator: inv?.creator_name || "-", to: m.to_email || "-", what: "Send failed", detail: (m.delivery || "").replace(/^failed:\s*/, "") });
        }
        if (inv && inv.status === "ESCALATED" && m.kind === "escalation") {
          o.attention.push({ when: new Date(m.created_at as unknown as string).toISOString(), campaign_id: c.id, invite: inv.invite_id || "-", creator: inv.creator_name || "-", to: m.to_email || "-", what: "Needs your decision", detail: inv.outcome_reason || "Escalated to the manager." });
        }
      }
      o.campaigns.push(row);
    })
  );
  o.campaigns.sort((a, b) => b.created_at.localeCompare(a.created_at));
  o.attention.sort((a, b) => b.when.localeCompare(a.when));
  o.attention = o.attention.slice(0, 12);
  return o;
}
