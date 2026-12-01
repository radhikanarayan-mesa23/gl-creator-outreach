/**
 * HTML email layout. Same flat green-on-paper language as the site,
 * built with tables + inline styles so it renders in Gmail, Outlook and Apple Mail.
 * Every email also keeps a plain-text part with the exact same content.
 */

export const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const C = {
  base: "#eef2ed",
  card: "#ffffff",
  ink: "#0f1f18",
  ink2: "#26372e",
  muted: "#4a5a52",
  line: "#d5e0d7",
  gold: "#1b5e43",
  goldLight: "#1b5e43",
  goldDeep: "#1b5e43",
  black: "#0b0b0b",
  soft: "#d5e6da",
  good: "#137a55", goodBg: "#e3f3ea",
  mid: "#a85a0c", midBg: "#fbeedd",
  bad: "#b3263b", badBg: "#fbe6e9",
  info: "#2a5bb8", infoBg: "#e6edf9",
  neutral: "#4f5a54", neutralBg: "#dde3de",
};
const SANS = `'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const DISPLAY = `'Bricolage Grotesque','Avenir Next','Segoe UI',Helvetica,Arial,sans-serif`;
const MONO = `'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;

export type Tone = "good" | "mid" | "bad" | "info" | "neutral" | "brand";
const toneColors = (t: Tone) =>
  t === "good" ? [C.good, C.goodBg] : t === "mid" ? [C.mid, C.midBg] : t === "bad" ? [C.bad, C.badBg] : t === "info" ? [C.info, C.infoBg] : t === "neutral" ? [C.neutral, C.neutralBg] : ["#1b5e43", C.soft];

export const statusTone = (s: string): Tone =>
  s === "CONFIRMED" ? "good" : s === "DECLINED" ? "bad" : s === "ESCALATED" ? "mid" : s === "NO_RESPONSE" ? "neutral" : "brand";

export function badge(text: string, tone: Tone) {
  const [fg, bg] = toneColors(tone);
  return `<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${bg};color:${fg};font:600 12px/1.2 ${MONO};letter-spacing:.04em;white-space:nowrap;">&#9679;&nbsp;${esc(text)}</span>`;
}

export const p = (html: string) => `<p style="margin:0 0 16px;font:16px/1.6 ${SANS};color:${C.ink2};">${html}</p>`;
export const h = (text: string) => `<h1 class="h" style="margin:14px 0 14px;font:700 26px/1.2 ${DISPLAY};color:${C.ink};letter-spacing:-.01em;">${text}</h1>`;

/** Key/value facts table (campaign brief, fees...). */
export function facts(rows: [string, string, boolean?][]) {
  const tr = rows
    .map(
      ([k, v, big], i) => `<tr>
  <td style="padding:12px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font:600 11px/1.4 ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${C.muted};width:38%;vertical-align:top;">${esc(k)}</td>
  <td style="padding:12px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font:${big ? `700 20px/1.3 ${MONO}` : `500 15px/1.45 ${SANS}`};color:${C.ink};vertical-align:top;">${v}</td>
</tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="facts" style="border-collapse:separate;border:1px solid ${C.line};border-radius:14px;background:#fffaf0;margin:4px 0 22px;">${tr}</table>`;
}

/** Callout box (reason, tip, error list). */
export function callout(html: string, tone: Tone = "brand", title?: string) {
  const [fg, bg] = toneColors(tone);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr><td style="background:${bg};border-left:4px solid ${fg};border-radius:0 12px 12px 0;padding:14px 16px;font:15px/1.55 ${SANS};color:${C.ink};">${title ? `<div style="font:700 13px/1.4 ${SANS};color:${fg};margin-bottom:4px;">${esc(title)}</div>` : ""}${html}</td></tr></table>`;
}

/** Quoted creator reply. */
export function quote(text: string) {
  return `<div style="margin:0 0 22px;padding:14px 16px;border-radius:12px;background:#faf5e8;border:1px solid ${C.line};font:14px/1.6 ${MONO};color:${C.ink2};white-space:pre-wrap;">${esc(text.trim())}</div>`;
}

/** Bulletproof buttons (mailto one-tap replies). */
export function buttons(btns: { label: string; href: string; primary?: boolean }[]) {
  const cells = btns
    .map((b) =>
      b.primary
        ? `<td style="padding:0 10px 10px 0;"><a href="${esc(b.href)}" style="display:inline-block;padding:14px 22px;border-radius:12px;background:${C.gold};color:#ffffff;text-decoration:none;font:600 15px/1 ${SANS};mso-padding-alt:0;">${esc(b.label)}</a></td>`
        : `<td style="padding:0 10px 10px 0;"><a href="${esc(b.href)}" style="display:inline-block;padding:13px 20px;border-radius:12px;border:1px solid #cdb67a;background:#ffffff;color:${C.ink};text-decoration:none;font:600 15px/1 ${SANS};">${esc(b.label)}</a></td>`
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px;"><tr>${cells}</tr></table>`;
}

export function mailto(to: string | undefined, subject: string, body: string) {
  if (!to) return "";
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Summary table with coloured status pills. */
export function summaryTable(lines: string[]) {
  const rows = lines
    .map((l, i) => {
      const [id, st, fee] = l.split("|").map((x) => x.trim());
      return `<tr>
  <td style="padding:12px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font:600 14px/1.3 ${MONO};color:${C.ink};">${esc(id)}</td>
  <td style="padding:12px 16px;${i ? `border-top:1px solid ${C.line};` : ""}">${badge(st, statusTone(st))}</td>
  <td align="right" style="padding:12px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font:600 14px/1.3 ${MONO};color:${C.ink};">${fee === "-" ? `<span style="color:${C.muted};">-</span>` : `&#8377;${Number(fee).toLocaleString("en-IN")}`}</td>
</tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid ${C.line};border-radius:14px;margin:4px 0 18px;">
<tr><td style="padding:10px 16px;font:600 11px ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${C.muted};background:#fffaf0;border-radius:14px 0 0 0;">Invite</td><td style="padding:10px 16px;font:600 11px ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${C.muted};background:#fffaf0;">Status</td><td align="right" style="padding:10px 16px;font:600 11px ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${C.muted};background:#fffaf0;border-radius:0 14px 0 0;">Fee</td></tr>
${rows}</table>`;
}

/** Plain lines block, exactly as the brief formats them. */
export function codeBlock(lines: string[]) {
  return `<div style="margin:0 0 22px;padding:16px 18px;border-radius:12px;background:#0f1f18;color:#e6f3ea;border:0;font:14px/1.8 ${MONO};white-space:pre;overflow-x:auto;">${lines.map(esc).join("<br>")}</div>`;
}

/** Row of small stat tiles. */
export function stats(items: { n: number; label: string; tone: Tone }[]) {
  const td = items
    .map((s) => {
      const [fg, bg] = toneColors(s.tone);
      return `<td width="${Math.floor(100 / items.length)}%" style="padding:4px;"><div style="background:${bg};border-radius:12px;padding:12px 8px;text-align:center;"><div style="font:700 24px/1.1 ${MONO};color:${fg};">${s.n}</div><div style="font:600 10.5px/1.3 ${SANS};letter-spacing:.06em;text-transform:uppercase;color:${fg};margin-top:4px;">${esc(s.label)}</div></div></td>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr>${td}</tr></table>`;
}

/** Full document wrapper. */
export function layout(o: { preheader: string; kicker: string; inviteId?: string; body: string; audience: "creator" | "manager" }) {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(o.kicker)}</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700&family=IBM+Plex+Mono:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap');
body{margin:0;padding:0;}
a{color:#1b5e43;}
@media (max-width:620px){ .wrap{padding:12px 8px !important;} .pad{padding:24px 20px !important;} .h{font-size:22px !important;} }
@media (prefers-color-scheme:dark){
  .card{background:#16201b !important;border-color:#1f2c26 !important;}
  .card p,.card td,.card div{color:#e9f0eb !important;}
  .h{color:#7bd3a5 !important;}
  .facts{background:#1f2c26 !important;border-color:#1f2c26 !important;}
}
</style>
</head>
<body style="margin:0;padding:0;background:${C.base};" bgcolor="#eef2ed">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(o.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" bgcolor="#eef2ed" style="background:${C.base};">
<tr><td align="center" class="wrap" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
    <tr><td bgcolor="#1b5e43" style="border-radius:4px 4px 0 0;background:#1b5e43;border:0;padding:22px 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font:700 20px/1 ${DISPLAY};color:#ffffff;letter-spacing:.02em;">Petalpost</td>
        <td align="right" style="font:600 11px/1 ${MONO};letter-spacing:.1em;text-transform:uppercase;color:#d5e6da;">${esc(o.kicker)}</td>
      </tr></table>
    </td></tr>
    <tr><td class="card pad" style="background:${C.card};border:1px solid ${C.line};border-top:0;border-radius:0 0 4px 4px;padding:32px;">
      ${o.body}
    </td></tr>
    <tr><td class="foot" align="center" style="padding:20px 12px 0;font:12.5px/1.6 ${SANS};color:#4a5a52;">
      ${o.inviteId ? `Reference <span style="font-family:${MONO};font-weight:600;">${esc(o.inviteId)}</span>. Keep it in the subject when you reply.<br>` : ""}
      ${o.audience === "creator" ? "Petalpost Skincare · Mumbai · Creator partnerships" : "Petalpost creator outreach · automated report for the brand manager"}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
