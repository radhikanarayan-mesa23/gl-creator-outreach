import { getRepo } from "./db";
import { analyzeReply, stripQuoted } from "./ai";
import { gmailConfigured } from "./gmail";
import { replyToFor, sendEmail, templates, type SummaryDetail } from "./email";
import type { ParsedRoster } from "./roster";
import type { Campaign, FinalStatus, Invitation, Message, ReplyAnalysis } from "./types";

/**
 * PROCESSING step: the negotiation rules, in plain code.
 * The AI (lib/ai.ts) only tells us what the creator said; everything here
 * decides what happens next, so the approved max can never be exceeded.
 */

const minutes = (name: string, def: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : def;
};
export const timers = () => ({
  reminderAfter: minutes("REMINDER_AFTER_MIN", 30),
  finalWait: minutes("FINAL_WAIT_MIN", 30),
  campaignDeadline: minutes("CAMPAIGN_DEADLINE_MIN", 115),
});

const nowIso = () => new Date().toISOString();
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// ---------------------------------------------------------------------------
// 1. Start a campaign from a validated roster
// ---------------------------------------------------------------------------

export async function startCampaign(roster: ParsedRoster, fileName: string | null) {
  const repo = getRepo();
  const campaign = await repo.createCampaign({ file_name: fileName, status: "active", errors: [] });
  const byId = new Map(roster.creators.map((c) => [c.creator_id.toLowerCase(), c]));

  const rows: Partial<Invitation>[] = roster.invitations.map((iv) => {
    const c = byId.get(iv.creator_id.toLowerCase())!;
    return {
      campaign_id: campaign.id,
      invite_id: iv.invite_id,
      creator_id: c.creator_id,
      creator_name: c.name,
      creator_email: c.email.trim(),
      niche: c.niche,
      standard_fee: c.standard_fee,
      max_fee: c.max_fee,
      campaign_name: iv.campaign,
      deliverables: iv.deliverables,
      post_deadline: iv.post_deadline,
      manager_email: iv.manager_email.trim(),
      state: "awaiting_reply",
      current_offer: c.standard_fee,
      awaiting_since: nowIso(),
    };
  });
  const invitations = await repo.insertInvitations(rows);

  // Every creator is offered the standard fee on file.
  const failed: { invite_id: string; email: string; error: string }[] = [];
  for (const inv of invitations) {
    try {
      const t = templates.offer(inv);
      const r = await sendEmail({ ...t, to: inv.creator_email, kind: "offer", campaignId: campaign.id, invitationId: inv.id, replyTo: gmailConfigured() ? undefined : replyToFor(inv) });
      if (!r.ok) failed.push({ invite_id: inv.invite_id, email: inv.creator_email, error: r.error || "send failed" });
    } catch (err) {
      failed.push({ invite_id: inv.invite_id, email: inv.creator_email, error: (err as Error).message });
    }
  }
  return { campaign, invitations, failed };
}

/** Tell the manager(s) the file is broken. Nothing goes to creators. */
export async function reportFileProblem(errors: string[], managerEmails: string[], fileName: string | null) {
  const repo = getRepo();
  const campaign = await repo.createCampaign({ file_name: fileName, status: "rejected", errors, completed_at: nowIso() });
  const t = templates.fileError(errors, fileName);
  for (const to of managerEmails) {
    await sendEmail({ ...t, to, kind: "file_error", campaignId: campaign.id });
  }
  return campaign;
}

// ---------------------------------------------------------------------------
// 2. Decide what to do with a reply (pure function, unit-tested)
// ---------------------------------------------------------------------------

export type Outgoing = { to: "creator" | "manager"; template: keyof typeof templates; args?: unknown[] };
export interface Decision {
  patch: Partial<Invitation>;
  emails: Outgoing[];
  note: string;
}

const briefMentions = (inv: Invitation, re: RegExp) => re.test(`${inv.campaign_name || ""} ${inv.deliverables || ""}`.toLowerCase());

function finalPatch(status: FinalStatus, reason: string, fee: number | null = null): Partial<Invitation> {
  return { state: "final", status, agreed_fee: fee, outcome_reason: reason };
}

function awaitPatch(extra: Partial<Invitation>): Partial<Invitation> {
  // A fresh wait starts: the creator gets (at most) one reminder in it.
  return { state: "awaiting_reply", awaiting_since: nowIso(), reminder_sent: false, ...extra };
}

export function decide(inv: Invitation, a: ReplyAnalysis, creatorText: string): Decision {
  // Opt-out: never email again, not even an acknowledgement.
  if (a.intent === "opt_out") {
    return { patch: { ...finalPatch("DECLINED", "Creator asked not to be emailed again."), opted_out: true }, emails: [], note: "Opted out" };
  }
  if (a.intent === "decline") {
    return { patch: finalPatch("DECLINED", "Creator declined."), emails: [{ to: "creator", template: "declineAck" }], note: "Declined" };
  }

  // Requests the brief doesn't cover go to the manager: neither agree nor refuse.
  const reasons: string[] = [];
  if (a.asks_exclusivity && !briefMentions(inv, /exclusiv/)) reasons.push("the creator raised exclusivity, which the brief does not cover");
  if (a.asks_usage_rights && !briefMentions(inv, /usage|reuse|re-use|ads|whitelist|paid/))
    reasons.push("the creator raised reuse of their content in ads (usage rights), which the brief does not cover");
  if (reasons.length) {
    const feeNote =
      a.fee != null
        ? `Fee mentioned by creator: ${inr(a.fee)}${a.fee > inv.max_fee ? " (above approved max)" : ""}. Current offer: ${inr(inv.current_offer)}.`
        : `Current offer: ${inr(inv.current_offer)}.`;
    const reason = reasons.join("; ").replace(/^./, (c) => c.toUpperCase()) + ".";
    return {
      patch: finalPatch("ESCALATED", reason),
      emails: [
        { to: "creator", template: "holding" },
        { to: "manager", template: "escalation", args: [reason, creatorText, feeNote] },
      ],
      note: "Escalated to manager",
    };
  }

  // Normalise "yes at a higher fee" into a counter.
  let intent = a.intent;
  if (intent === "accept" && a.fee != null && a.fee > inv.current_offer) intent = "counter";
  if (intent === "counter" && a.fee != null && a.fee <= inv.current_offer) intent = "accept";

  if (intent === "accept") {
    const fee = a.fee != null && a.fee > 0 ? a.fee : inv.current_offer;
    return {
      patch: finalPatch("CONFIRMED", `Creator said yes at ${inr(fee)}.`, fee),
      emails: [{ to: "creator", template: "confirm", args: [fee] }],
      note: `Confirmed at ${fee}`,
    };
  }

  if (intent === "counter" && a.fee != null) {
    if (a.fee <= inv.max_fee) {
      return {
        patch: finalPatch("CONFIRMED", `Creator asked for ${inr(a.fee)}, within the approved max; agreed.`, a.fee),
        emails: [{ to: "creator", template: "confirm", args: [a.fee] }],
        note: `Agreed counter at ${a.fee}`,
      };
    }
    if (!inv.countered_with_max) {
      return {
        patch: awaitPatch({ current_offer: inv.max_fee, countered_with_max: true }),
        emails: [{ to: "creator", template: "counter", args: [a.fee] }],
        note: `Asked ${a.fee} > max; offered max ${inv.max_fee}`,
      };
    }
    return {
      patch: finalPatch("DECLINED", `Creator still wanted ${inr(a.fee)} after our final offer of ${inr(inv.max_fee)}.`),
      emails: [{ to: "creator", template: "politeNo" }],
      note: "Still above max: polite no",
    };
  }

  // Unclear (or "more" with no number): ask once, then treat as no.
  if (!inv.clarification_asked) {
    return { patch: awaitPatch({ clarification_asked: true }), emails: [{ to: "creator", template: "clarify" }], note: "Asked for clarification" };
  }
  return {
    patch: finalPatch("DECLINED", "Reply was still unclear after one clarification; treated as no."),
    emails: [{ to: "creator", template: "unclearClose" }],
    note: "Still unclear: treated as no",
  };
}

// ---------------------------------------------------------------------------
// 3. Handle an incoming reply
// ---------------------------------------------------------------------------

export async function handleReply(invitationId: string, rawText: string, meta: { from?: string; subject?: string; providerId?: string; messageId?: string } = {}) {
  const repo = getRepo();
  let inv = await repo.getInvitation(invitationId);
  if (!inv) return { ok: false, error: "Invitation not found" };
  const text = stripQuoted(rawText) || rawText.trim();

  if (inv.state === "final") {
    await repo.insertMessage({
      campaign_id: inv.campaign_id, invitation_id: inv.id, direction: "in", kind: "reply",
      from_email: meta.from || inv.creator_email, subject: meta.subject || null, body: text, provider_id: meta.providerId || null, delivery: meta.messageId ? `mid:${meta.messageId}` : null,
      ai: { note: `Ignored: invitation already ${inv.status}` },
    });
    return { ok: true, ignored: true, status: inv.status };
  }

  const analysis = await analyzeReply(inv, text);
  await repo.insertMessage({
    campaign_id: inv.campaign_id, invitation_id: inv.id, direction: "in", kind: "reply",
    from_email: meta.from || inv.creator_email, subject: meta.subject || null, body: text, provider_id: meta.providerId || null, delivery: meta.messageId ? `mid:${meta.messageId}` : null,
    ai: analysis,
  });

  // Optimistic concurrency: re-read and retry if another process updated it.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (inv.state === "final") return { ok: true, ignored: true, status: inv.status };
    const d = decide(inv, analysis, text);
    const okUpdate = await repo.updateInvitation(inv.id, inv.version, d.patch);
    if (okUpdate) {
      const updated: Invitation = { ...inv, ...d.patch };
      await sendDecisionEmails(updated, d.emails);
      await maybeFinishCampaign(inv.campaign_id);
      return { ok: true, analysis, decision: d.note, status: updated.status, state: updated.state };
    }
    const fresh = await repo.getInvitation(inv.id);
    if (!fresh) break;
    inv = fresh;
  }
  return { ok: false, error: "Could not update invitation (concurrent change)" };
}

async function sendDecisionEmails(inv: Invitation, emails: Outgoing[]) {
  for (const e of emails) {
    if (e.to === "creator" && inv.opted_out) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = (templates[e.template] as any)(inv, ...(e.args || []));
    await sendEmail({
      ...t,
      to: e.to === "creator" ? inv.creator_email : inv.manager_email,
      kind: e.template === "declineAck" || e.template === "politeNo" || e.template === "unclearClose" ? "decline" : (e.template as never),
      campaignId: inv.campaign_id,
      invitationId: inv.id,
      replyTo: e.to === "creator" ? replyToFor(inv) : undefined,
    });
  }
}

// ---------------------------------------------------------------------------
// 4. Timers: reminders, no-response, campaign deadline, summary
// ---------------------------------------------------------------------------

export async function tick(now = Date.now()) {
  const repo = getRepo();
  const t = timers();
  const report: string[] = [];
  const active = await repo.listActiveCampaigns();
  for (const c of active) {
    const invs = await repo.listInvitations(c.id);
    const pastDeadline = now - Date.parse(c.created_at) >= t.campaignDeadline * 60000;
    for (const inv of invs) {
      if (inv.state === "final") continue;
      const waited = (now - Date.parse(inv.awaiting_since)) / 60000;
      if (pastDeadline) {
        if (await repo.updateInvitation(inv.id, inv.version, finalPatch("NO_RESPONSE", "No final answer before the campaign deadline.")))
          report.push(`${inv.invite_id}: NO_RESPONSE (deadline)`);
      } else if (!inv.reminder_sent && waited >= t.reminderAfter) {
        if (await repo.updateInvitation(inv.id, inv.version, { reminder_sent: true, awaiting_since: new Date(now).toISOString() })) {
          if (!inv.opted_out) {
            const tpl = templates.reminder(inv);
            await sendEmail({ ...tpl, to: inv.creator_email, kind: "reminder", campaignId: c.id, invitationId: inv.id, replyTo: gmailConfigured() ? undefined : replyToFor(inv) });
          }
          report.push(`${inv.invite_id}: reminder sent`);
        }
      } else if (inv.reminder_sent && waited >= t.finalWait) {
        if (await repo.updateInvitation(inv.id, inv.version, finalPatch("NO_RESPONSE", "No reply after one reminder.")))
          report.push(`${inv.invite_id}: NO_RESPONSE`);
      }
    }
    if (await maybeFinishCampaign(c.id)) report.push(`campaign ${c.id}: summary sent`);
  }
  return report;
}

const LABEL: Partial<Record<string, string>> = {
  offer: "Offer sent",
  reminder: "Reminder sent (no reply yet)",
  clarify: "Asked the creator to clarify",
  counter: "Counter-offer sent",
  confirm: "Confirmation sent",
  decline: "Polite decline sent",
  holding: "Holding reply sent (escalated to manager)",
};
const fmtWhen = (iso: string | Date) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

/** Whole conversation with one creator, oldest first, for the manager summary. */
export function storyOf(inv: Invitation, msgs: Message[]) {
  const out: { when: string; who: "GL" | "Creator"; label: string; text?: string }[] = [];
  const mine = msgs.filter((m) => m.invitation_id === inv.id && m.kind !== "escalation").sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  for (const m of mine) {
    if (m.kind === "bounce" && m.direction === "in") {
      out.push({ when: fmtWhen(m.created_at), who: "GL", label: "Email could not be delivered", text: m.body || "" });
      continue;
    }
    if (m.kind === "bounce") continue;
    if (m.direction === "in") {
      const a = m.ai as { intent?: string; fee?: number | null; asks_exclusivity?: boolean; asks_usage_rights?: boolean } | null;
      const bits = a ? [a.intent && `read as ${a.intent}`, a.fee ? `fee ${a.fee}` : "", a.asks_exclusivity ? "asks exclusivity" : "", a.asks_usage_rights ? "asks ad reuse" : ""].filter(Boolean) : [];
      out.push({ when: fmtWhen(m.created_at), who: "Creator", label: `Replied${bits.length ? ` (${bits.join(", ")})` : ""}`, text: stripQuoted(m.body || "") || (m.body || "").trim() });
    } else {
      const label = LABEL[m.kind] || m.kind;
      const fee = m.kind === "counter" ? ` at ${inv.max_fee}` : m.kind === "offer" ? ` at ${inv.standard_fee}` : "";
      out.push({ when: fmtWhen(m.created_at), who: "GL", label: label.replace(/^(Offer sent|Counter-offer sent)$/, `$1${fee}`) });
    }
  }
  if (inv.status === "ESCALATED") out.push({ when: "", who: "GL", label: `Escalated to you: ${inv.outcome_reason || "needs a decision"}` });
  if (inv.status === "NO_RESPONSE" && !inv.outcome_reason?.startsWith("Email bounced")) out.push({ when: "", who: "GL", label: "No reply after the offer and one reminder, closed as unreplied" });
  return out;
}

const HARD_FAILS = new Set(["hard_bounce", "blocked", "invalid_email", "invalid", "error", "hardbounce"]);
const SOFT_FAILS = new Set(["soft_bounce", "softbounce"]);

/** Brevo told us an email to a creator could not be delivered. Record it, close the invitation, tell the manager. */
export async function handleDeliveryFailure(event: string, email: string, subject: string, reason: string) {
  const ev = event.toLowerCase();
  const hard = HARD_FAILS.has(ev);
  if (!hard && !SOFT_FAILS.has(ev)) return { ignored: true, event };
  const inviteId = subject.match(/\[\s*(INV-[A-Za-z0-9_-]+)\s*\]/i)?.[1];
  if (!inviteId) return { ignored: true, reason: "no invite id in subject" };
  const repo = getRepo();
  const open = (await repo.findOpenInvitations(inviteId, email)).filter((i) => i.state !== "final");
  const why = reason ? reason.slice(0, 200) : ev === "hard_bounce" ? "the mailbox does not exist" : ev.replace(/_/g, " ");
  let handled = 0;
  for (const inv of open) {
    await repo.insertMessage({
      campaign_id: inv.campaign_id, invitation_id: inv.id, direction: "in", kind: "bounce",
      from_email: email, subject, body: `Email not delivered (${ev}): ${why}`,
    });
    if (!hard) continue;
    const ok = await repo.updateInvitation(inv.id, inv.version, finalPatch("NO_RESPONSE", `Email bounced: ${why}`));
    if (!ok) continue;
    handled++;
    const camp = inv.campaign_name;
    await sendEmail({
      to: inv.manager_email,
      subject: `[${inv.invite_id}] Email not delivered: ${camp}`,
      text: `The offer email to ${inv.creator_name} <${email}> for "${camp}" could not be delivered (${why}).\n\nPlease check the address in the roster and upload a corrected one. This invitation has been closed as NO_RESPONSE.\n\n- GL creator outreach`,
      kind: "bounce", campaignId: inv.campaign_id, invitationId: inv.id,
    });
    await maybeFinishCampaign(inv.campaign_id);
  }
  return { event: ev, invite: inviteId, matched: open.length, closed: handled };
}

export function summaryLine(inv: Invitation) {
  const status = inv.status || "NO_RESPONSE";
  const fee = status === "CONFIRMED" && inv.agreed_fee != null ? String(inv.agreed_fee) : "-";
  return `${inv.invite_id} | ${status} | ${fee}`;
}

/** When every invitation is final, send each manager one summary email. */
export async function maybeFinishCampaign(campaignId: string): Promise<boolean> {
  const repo = getRepo();
  const c = await repo.getCampaign(campaignId);
  if (!c) return false;
  const stuck = c.status === "completed" && !c.summary_text; // claimed earlier but the email never went out
  if (!stuck && (c.status !== "active" || c.summary_sent_at)) return false;
  const invs = await repo.listInvitations(campaignId);
  if (invs.some((i) => i.state !== "final")) return false;

  // Claim the campaign first (atomic) so the summary is only sent once.
  if (!stuck && !(await repo.claimCampaignForSummary(campaignId))) return false;

  const byManager = new Map<string, Invitation[]>();
  for (const i of invs) {
    const k = i.manager_email.toLowerCase();
    byManager.set(k, [...(byManager.get(k) || []), i]);
  }
  const allText: string[] = [];
  for (const [mgr, list] of byManager) {
    list.sort((a, b) => a.invite_id.localeCompare(b.invite_id, undefined, { numeric: true }));
    const lines = list.map(summaryLine);
    allText.push(lines.join("\n"));
    let details: SummaryDetail[] = [];
    try {
      const msgs = await repo.listMessages(campaignId);
      details = list.map((inv) => ({ inv, events: storyOf(inv, msgs) }));
    } catch (err) {
      console.error("summary story failed, sending short summary", err);
    }
    let tpl: ReturnType<typeof templates.summary>;
    try {
      tpl = templates.summary(lines, details);
    } catch (err) {
      console.error("summary template failed, sending plain summary", err);
      tpl = { subject: "[GL Creator Outreach] Summary", text: lines.join("\n"), html: undefined as never };
    }
    await sendEmail({ ...tpl, to: mgr, kind: "summary", campaignId });
  }
  await repo.updateCampaign(campaignId, { summary_text: allText.join("\n") });
  return true;
}

export async function campaignView(id: string) {
  const repo = getRepo();
  const c = await repo.getCampaign(id);
  if (!c) return null;
  const [invitations, messages] = await Promise.all([repo.listInvitations(id), repo.listMessages(id)]);
  const summary = invitations
    .slice()
    .sort((a, b) => a.invite_id.localeCompare(b.invite_id, undefined, { numeric: true }))
    .map((i) => (i.state === "final" ? summaryLine(i) : `${i.invite_id} | PENDING | -`));
  return { campaign: c as Campaign, invitations, messages, summary };
}
