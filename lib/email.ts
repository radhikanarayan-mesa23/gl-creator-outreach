import { getRepo } from "./db";
import type { Invitation, MessageKind } from "./types";
import { badge, buttons, callout, codeBlock, esc, facts, h, layout, mailto, p, quote, stats, summaryTable } from "./emailHtml";

/** OUTPUT step: send an email via Resend (or log it in mock mode) and record it. */

export const emailMode = () => (process.env.RESEND_API_KEY ? "live" : "mock");
const FROM = () => process.env.EMAIL_FROM || "Petalpost Partnerships <outreach@petalpost.example>";

/** Address creators reply to. Plus-addressing lets us route each reply to its invitation. */
export function replyToFor(inv: Pick<Invitation, "id">): string | undefined {
  const domain = process.env.INBOUND_DOMAIN;
  if (!domain) return undefined;
  return `reply+${inv.id}@${domain}`;
}

let lastSend = 0;
async function throttle() {
  const wait = lastSend + 600 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastSend = Date.now();
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  kind: MessageKind;
  campaignId: string | null;
  invitationId?: string | null;
  replyTo?: string;
}

export async function sendEmail(e: OutgoingEmail): Promise<{ ok: boolean; id?: string; error?: string }> {
  let delivery = "mock";
  let providerId: string | undefined;
  let result: { ok: boolean; id?: string; error?: string } = { ok: true };

  if (emailMode() === "live") {
    try {
      // Resend allows ~2 requests/second: space calls out and retry on 429.
      let res: Response | null = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        await throttle();
        res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: FROM(),
          to: [e.to],
          subject: e.subject,
          text: e.text,
          ...(e.html ? { html: e.html } : {}),
          ...(e.replyTo ? { reply_to: e.replyTo } : {}),
        }),
        });
        if (res.status !== 429) break;
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
      res = res!;
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) {
        delivery = `failed: ${data.message || res.status}`;
        result = { ok: false, error: data.message || `HTTP ${res.status}` };
      } else {
        delivery = "sent";
        providerId = data.id;
        result = { ok: true, id: data.id };
      }
    } catch (err) {
      delivery = `failed: ${(err as Error).message}`;
      result = { ok: false, error: (err as Error).message };
    }
  }

  try {
    await getRepo().insertMessage({
      campaign_id: e.campaignId,
      invitation_id: e.invitationId ?? null,
      direction: "out",
      kind: e.kind,
      to_email: e.to,
      from_email: FROM(),
      subject: e.subject,
      body: e.text,
      provider_id: providerId ?? null,
      delivery,
    });
  } catch (err) {
    console.error("Could not log outgoing email", err);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Templates. Every creator/manager email about an invitation starts with [INV-xxx].
// Each returns the same message as plain text (what tests and the dashboard read)
// and as designed HTML (what people see).
// ---------------------------------------------------------------------------

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const inrH = (n: number) => `&#8377;${n.toLocaleString("en-IN")}`;
const first = (inv: Invitation) => (inv.creator_name || "there").split(" ")[0];
const sign = "\n\nWarm regards,\nPetalpost Partnerships\nPetalpost Skincare, Mumbai";
const signH = p(`Warm regards,<br><b>Petalpost Partnerships</b>`);
const camp = (inv: Invitation) => inv.campaign_name || "Petalpost campaign";

function briefBlock(inv: Invitation) {
  return [`Campaign: ${inv.campaign_name || "-"}`, `Deliverables: ${inv.deliverables || "-"}`, `Posting deadline: ${inv.post_deadline || "-"}`].join("\n");
}
function briefFacts(inv: Invitation, feeLabel?: string, fee?: number) {
  const rows: [string, string, boolean?][] = [
    ["Campaign", esc(inv.campaign_name || "-")],
    ["Deliverables", esc(inv.deliverables || "-")],
    ["Posting deadline", esc(prettyDate(inv.post_deadline))],
  ];
  if (feeLabel && fee != null) rows.push([feeLabel, inrH(fee), true]);
  return facts(rows);
}
function prettyDate(d: string | null) {
  if (!d) return "-";
  const t = Date.parse(d);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : d;
}
/** One-tap reply buttons: open the creator's mail app with a reply already written. */
function replyButtons(inv: Invitation, subject: string, yes: { label: string; body: string }, no = true) {
  const to = replyToFor(inv);
  if (!to) return "";
  const re = `Re: ${subject}`;
  const list = [{ label: yes.label, href: mailto(to, re, yes.body), primary: true }];
  if (no) list.push({ label: "Not this time", href: mailto(to, re, "Thanks, but I'll pass on this one."), primary: false });
  return buttons(list) + `<p style="margin:0 0 20px;font:13px/1.5 -apple-system,Segoe UI,sans-serif;color:#7a6c4d;">Or just hit reply in your own words. A one-line answer is enough.</p>`;
}
const creatorMail = (inv: Invitation, kicker: string, preheader: string, body: string) =>
  layout({ audience: "creator", kicker, preheader, inviteId: inv.invite_id, body });

export const templates = {
  offer: (inv: Invitation) => {
    const subject = `[${inv.invite_id}] Collaboration invite: ${camp(inv)}`;
    return {
      subject,
      text:
        `Hi ${first(inv)},\n\nWe'd love to have you on our next Petalpost campaign.\n\n${briefBlock(inv)}\n` +
        `Fee: ${inr(inv.standard_fee)}\n\n` +
        `Could you reply to this email to let us know if you're in at ${inr(inv.standard_fee)}? ` +
        `A simple "Yes, confirmed" is all we need.` +
        sign,
      html: creatorMail(inv, "Collaboration invite", `${camp(inv)}: ${inr(inv.standard_fee)} for ${inv.deliverables || "a post"}. Are you in?`,
        badge("Invitation", "brand") + h(`Hi ${esc(first(inv))}, want to glow with us?`) +
        p(`We'd love to have you on our next Petalpost campaign. Here's the brief:`) +
        briefFacts(inv, "Your fee", inv.standard_fee) +
        p(`Are you in at <b>${inrH(inv.standard_fee)}</b>? A simple “Yes, confirmed” is all we need.`) +
        replyButtons(inv, subject, { label: `Yes, I'm in at ${inr(inv.standard_fee)}`, body: `Yes, confirmed at ${inr(inv.standard_fee)}.` }) +
        signH),
    };
  },
  reminder: (inv: Invitation) => {
    const subject = `[${inv.invite_id}] Reminder: ${camp(inv)}`;
    return {
      subject,
      text:
        `Hi ${first(inv)},\n\nJust a gentle reminder about our invitation below. We're locking the line-up soon.\n\n` +
        `${briefBlock(inv)}\nFee on offer: ${inr(inv.current_offer)}\n\n` +
        `Please reply to let us know if you're in.` +
        sign,
      html: creatorMail(inv, "Gentle reminder", `We're locking the ${camp(inv)} line-up soon. Still keen?`,
        badge("Reminder", "info") + h(`Still keen, ${esc(first(inv))}?`) +
        p(`Just a gentle nudge about our invitation. We're locking the line-up soon and would love to have you in it.`) +
        briefFacts(inv, "Fee on offer", inv.current_offer) +
        replyButtons(inv, subject, { label: `Yes, count me in`, body: `Yes, confirmed at ${inr(inv.current_offer)}.` }) +
        signH),
    };
  },
  clarify: (inv: Invitation) => {
    const subject = `[${inv.invite_id}] Quick check: ${camp(inv)}`;
    return {
      subject,
      text:
        `Hi ${first(inv)},\n\nThanks for getting back to us! We weren't quite sure from your reply whether you'd like to go ahead.\n\n` +
        `Could you confirm with a clear yes or no for ${inr(inv.current_offer)}? If you have a different fee in mind, please tell us the exact amount.` +
        sign,
      html: creatorMail(inv, "Quick check", `Just need a clear yes or no for ${inr(inv.current_offer)}.`,
        badge("Quick check", "info") + h(`Just making sure we got you right`) +
        p(`Thanks for getting back to us, ${esc(first(inv))}! We weren't quite sure from your reply whether you'd like to go ahead.`) +
        callout(`Could you confirm with a clear <b>yes or no</b> for <b>${inrH(inv.current_offer)}</b>? If you have a different fee in mind, tell us the exact amount.`, "info") +
        replyButtons(inv, subject, { label: `Yes, at ${inr(inv.current_offer)}`, body: `Yes, confirmed at ${inr(inv.current_offer)}.` }) +
        signH),
    };
  },
  counter: (inv: Invitation, asked: number) => {
    const subject = `[${inv.invite_id}] Our best offer: ${camp(inv)}`;
    return {
      subject,
      text:
        `Hi ${first(inv)},\n\nThank you for coming back with ${inr(asked)}. We really value your work, but that is above our budget for this campaign.\n\n` +
        `The best we can do is ${inr(inv.max_fee)}, which is our final offer. Please reply to confirm if that works for you.` +
        sign,
      html: creatorMail(inv, "Our best offer", `Our final offer is ${inr(inv.max_fee)}.`,
        badge("Final offer", "brand") + h(`Our best offer for you`) +
        p(`Thank you for coming back with ${inrH(asked)}, ${esc(first(inv))}. We really value your work, but that's above our budget for this campaign.`) +
        facts([["You asked for", `<s style="color:#7a6c4d;">${inrH(asked)}</s>`], ["Our final offer", inrH(inv.max_fee), true]]) +
        p(`This is the most we can offer for this campaign. Does it work for you?`) +
        replyButtons(inv, subject, { label: `Accept ${inr(inv.max_fee)}`, body: `Okay, I accept ${inr(inv.max_fee)}.` }) +
        signH),
    };
  },
  confirm: (inv: Invitation, fee: number) => {
    const subject = `[${inv.invite_id}] Confirmed: ${camp(inv)} at ${inr(fee)}`;
    return {
      subject,
      text:
        `Hi ${first(inv)},\n\nWonderful, you're confirmed!\n\n${briefBlock(inv)}\nAgreed fee: ${inr(fee)}\n\n` +
        `Our brand manager will share product and posting details shortly.` +
        sign,
      html: creatorMail(inv, "You're confirmed", `Deal locked at ${inr(fee)}. Product details coming soon.`,
        badge("Confirmed", "good") + h(`You're in, ${esc(first(inv))}! &#10024;`) +
        p(`Wonderful, the collaboration is locked. Here's what we agreed:`) +
        briefFacts(inv, "Agreed fee", fee) +
        callout(`<b>What happens next:</b> our brand manager will share the product and posting details shortly.`, "good") +
        signH),
    };
  },
  declineAck: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Thank you: ${camp(inv)}`,
    text: `Hi ${first(inv)},\n\nThanks for letting us know. No problem at all. We hope to work together on a future campaign.` + sign,
    html: creatorMail(inv, "Thank you", "No problem at all. Hope to work together soon.",
      h(`Thanks for letting us know`) + p(`No problem at all, ${esc(first(inv))}. We hope to work together on a future campaign.`) + signH),
  }),
  politeNo: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Thank you: ${camp(inv)}`,
    text:
      `Hi ${first(inv)},\n\nThank you for considering it. Unfortunately we can't go beyond ${inr(inv.max_fee)} for this campaign, ` +
      `so we'll have to pass this time. We'd love to work together on a future campaign.` +
      sign,
    html: creatorMail(inv, "Thank you", "We'll have to pass this time.",
      h(`Thank you for considering it`) +
      p(`Unfortunately we can't go beyond <b>${inrH(inv.max_fee)}</b> for this campaign, so we'll have to pass this time, ${esc(first(inv))}.`) +
      p(`We'd genuinely love to work together on a future campaign.`) + signH),
  }),
  unclearClose: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Thank you: ${camp(inv)}`,
    text:
      `Hi ${first(inv)},\n\nThanks for your reply. As we couldn't get a clear confirmation, we'll take it as a pass for this campaign. ` +
      `We hope to work together another time.` +
      sign,
    html: creatorMail(inv, "Thank you", "We'll take it as a pass this time.",
      h(`Thanks for your reply`) + p(`As we couldn't get a clear confirmation, we'll take it as a pass for this campaign, ${esc(first(inv))}. We hope to work together another time.`) + signH),
  }),
  holding: (inv: Invitation) => ({
    subject: `[${inv.invite_id}] Re: ${camp(inv)}`,
    text:
      `Hi ${first(inv)},\n\nThanks for your reply. Your request goes beyond the brief we can confirm on our own, ` +
      `so we've passed it to our brand manager. She will get back to you directly.` +
      sign,
    html: creatorMail(inv, "With our manager", "Your request is with our brand manager.",
      badge("With our brand manager", "mid") + h(`We've passed this on`) +
      p(`Thanks for your reply, ${esc(first(inv))}. Your request goes beyond the brief we can confirm on our own, so we've handed it to our brand manager.`) +
      callout(`She'll get back to you directly. No need to do anything for now.`, "mid") + signH),
  }),
  escalation: (inv: Invitation, reason: string, creatorText: string, feeNote: string) => ({
    subject: `ESCALATION [${inv.invite_id}]`,
    text:
      `Hi,\n\nInvitation ${inv.invite_id} needs your decision.\n\n` +
      `Creator: ${inv.creator_name || inv.creator_id} <${inv.creator_email}>\n` +
      `${briefBlock(inv)}\n` +
      `Standard fee: ${inr(inv.standard_fee)} | Approved max: ${inr(inv.max_fee)}\n` +
      `${feeNote}\n\n` +
      `Why this is escalated: ${reason}\n\n` +
      `The system has neither agreed to nor refused this request, and has told the creator you'll be in touch.\n\n` +
      `Creator's reply:\n----------------\n${creatorText.trim()}\n----------------\n\n` +
      `- Petalpost creator outreach`,
    html: layout({
      audience: "manager", kicker: "Needs your decision", inviteId: inv.invite_id, preheader: `${inv.creator_name || inv.creator_id}: ${reason}`,
      body:
        badge(`Escalated · ${inv.invite_id}`, "mid") + h(`${esc(inv.creator_name || inv.creator_id)} needs your call`) +
        callout(esc(reason), "mid", "Why this came to you") +
        facts([
          ["Creator", `${esc(inv.creator_name || inv.creator_id)}<br><a href="mailto:${esc(inv.creator_email)}">${esc(inv.creator_email)}</a>`],
          ["Campaign", esc(inv.campaign_name || "-")],
          ["Deliverables", esc(inv.deliverables || "-")],
          ["Standard / max", `${inrH(inv.standard_fee)} / ${inrH(inv.max_fee)}`],
          ["Fee status", esc(feeNote)],
        ]) +
        `<div style="font:600 11px/1.4 -apple-system,Segoe UI,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#7a6c4d;margin:0 0 8px;">Creator's reply</div>` +
        quote(creatorText) +
        p(`The system has <b>neither agreed to nor refused</b> this request, and has told the creator you'll be in touch. Reply to them directly to decide.`) +
        buttons([{ label: `Reply to ${(inv.creator_name || "creator").split(" ")[0]}`, href: `mailto:${inv.creator_email}?subject=${encodeURIComponent(`Re: [${inv.invite_id}] ${camp(inv)}`)}`, primary: true }]),
    }),
  }),
  /** Final report. Text body is exactly the brief's lines. */
  summary: (lines: string[]) => {
    const n = (s: string) => lines.filter((l) => l.split("|")[1]?.trim() === s).length;
    const total = lines.reduce((acc, l) => { const f = Number(l.split("|")[2]?.trim()); return Number.isFinite(f) ? acc + f : acc; }, 0);
    return {
      subject: "Creator outreach summary",
      text: lines.join("\n"),
      html: layout({
        audience: "manager", kicker: "Outreach summary", preheader: `${n("CONFIRMED")} confirmed, ${n("ESCALATED")} need your decision.`,
        body:
          badge("All invitations settled", "good") + h(`Your campaign is accounted for`) +
          p(`Every creator is either confirmed or clearly accounted for. Nobody is still being chased.`) +
          stats([
            { n: n("CONFIRMED"), label: "Confirmed", tone: "good" },
            { n: n("DECLINED"), label: "Declined", tone: "bad" },
            { n: n("ESCALATED"), label: "Escalated", tone: "mid" },
            { n: n("NO_RESPONSE"), label: "No reply", tone: "neutral" },
          ]) +
          summaryTable(lines) +
          (total ? p(`Total committed: <b style="font-family:'IBM Plex Mono',monospace;">${inrH(total)}</b>`) : "") +
          (n("ESCALATED") ? callout(`${n("ESCALATED")} invitation(s) need your decision. Look for the <b>ESCALATION</b> emails.`, "mid") : "") +
          `<div style="font:600 11px/1.4 -apple-system,Segoe UI,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#7a6c4d;margin:0 0 8px;">Plain lines</div>` +
          codeBlock(lines),
      }),
    };
  },
  fileError: (errors: string[], fileName: string | null) => ({
    subject: "Creator outreach: roster file has problems",
    text:
      `Hi,\n\nThe creator roster${fileName ? ` "${fileName}"` : ""} could not be processed, so no emails were sent to any creator.\n\n` +
      `Please fix the following and upload it again:\n\n${errors.map((e) => `- ${e}`).join("\n")}\n\n- Petalpost creator outreach`,
    html: layout({
      audience: "manager", kicker: "Upload problem", preheader: `${errors.length} problem(s) found. Nothing was sent to creators.`,
      body:
        badge("Roster rejected", "bad") + h(`We couldn't process that roster`) +
        p(`The file${fileName ? ` <b>${esc(fileName)}</b>` : ""} has ${errors.length} problem(s), so <b>no emails were sent to any creator</b>.`) +
        callout(`<ul style="margin:0;padding-left:18px;">${errors.map((e) => `<li style="margin:4px 0;">${esc(e)}</li>`).join("")}</ul>`, "bad", "Fix these and upload again") +
        p(`Use the Petalpost template: a <b>Creators</b> sheet and an <b>Invitations</b> sheet.`),
    }),
  }),
};
