"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Campaign, Invitation, Message } from "@/lib/types";

type View = { ok: boolean; error?: string; campaign: Campaign; invitations: Invitation[]; messages: Message[]; summary: string[] };

const SAMPLES = [
  "Yes, happy to do it. Confirmed!",
  "I'd do it for 12000.",
  "My rate is 20000, I have 80k followers and another brand offered more.",
  "Okay, fine, I accept your final offer.",
  "Sounds interesting, maybe? Let me think.",
  "Yes at 11000, but I need 3 months exclusivity.",
  "Can you use my reel in your paid ads? Then 15000.",
  "Not interested, thanks.",
  "Please stop emailing me.",
];
const STATUSES = ["CONFIRMED", "DECLINED", "ESCALATED", "NO_RESPONSE", "PENDING"] as const;
const LABEL: Record<string, string> = { CONFIRMED: "Confirmed", DECLINED: "Declined", ESCALATED: "Escalated", NO_RESPONSE: "No response", PENDING: "Pending" };

const inr = (n: number | null | undefined) => (n == null ? "-" : `₹${n.toLocaleString("en-IN")}`);
const time = (s: string) => new Date(s).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const when = (s: string) => new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export default function Dashboard({ id }: { id: string }) {
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const msgCount = view?.messages.length ?? 0;
  useEffect(() => { const el = threadRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }, [sel, msgCount]);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/campaigns/${id}`, { cache: "no-store" });
      const d = (await r.json()) as View;
      if (!d.ok) setErr(d.error || "Could not load campaign");
      else { setView(d); setErr(null); }
    } catch (e) { setErr((e as Error).message); }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(async () => {
      if (document.hidden) return;
      await fetch("/api/tick", { method: "POST" }).catch(() => {});
      load();
    }, 8000);
    return () => clearInterval(t);
  }, [load]);

  if (err) return <div className="alert err" role="alert"><b>{err}</b></div>;
  if (!view) return <div className="empty" role="status">Loading campaign…</div>;
  const { campaign, invitations, messages, summary } = view;

  if (campaign.status === "rejected") {
    return (
      <>
        <div className="dash-head">
          <div>
            <span className="pill rejected">Roster rejected</span>
            <h1>Nothing was sent to creators</h1>
            <p className="sub">{campaign.file_name} · uploaded {when(campaign.created_at)}</p>
          </div>
          <a className="btn ghost sm" href="/">Upload a fixed file</a>
        </div>
        <div className="alert err">
          <b>Fix these {campaign.errors.length} problem(s) and upload again:</b>
          <ul>{campaign.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
        <h2 className="section">What the manager was told</h2>
        <div className="thread">
          {messages.map((m) => <Msg key={m.id} m={m} />)}
          {!messages.length && <p className="empty">No valid manager email in the file, so the problems are shown here only.</p>}
        </div>
      </>
    );
  }

  const count = (s: string) => invitations.filter((i) => (i.status || "PENDING") === s).length;
  const settled = invitations.filter((i) => i.state === "final").length;
  const selected = invitations.find((i) => i.id === sel) || null;
  const thread = selected ? messages.filter((m) => m.invitation_id === selected.id) : messages.filter((m) => m.kind === "summary" || m.kind === "escalation");

  async function send(text: string) {
    if (!selected || !text.trim()) return;
    setBusy(true);
    await fetch("/api/simulate-reply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invitation_id: selected.id, text }) });
    setReply("");
    await load();
    setBusy(false);
  }

  async function copySummary() {
    try { await navigator.clipboard.writeText(summary.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch {}
  }

  return (
    <>
      <div className="dash-head">
        <div>
          <span className={`pill ${campaign.status}`}>{campaign.status === "active" ? "Outreach live" : "All settled"}</span>
          <h1>{invitations[0]?.campaign_name || "Campaign"}</h1>
          <p className="sub">{campaign.file_name} · uploaded {when(campaign.created_at)} · <span className="num">{settled}/{invitations.length}</span> settled</p>
        </div>
        <div className="row">
          {campaign.status === "active" && <span className="live"><i aria-hidden="true" /> Live · refreshes every 8s</span>}
          <button className="btn ghost sm" onClick={async () => { await fetch("/api/tick", { method: "POST" }); load(); }}>Refresh now</button>
        </div>
      </div>

      <div className="stats" role="status" aria-live="polite" aria-label="Invitation counts">
        {STATUSES.map((s) => (
          <div className="glass stat" key={s}>
            <b key={count(s)} className="tick">{count(s)}</b>
            <span className={`pill ${s}`}>{LABEL[s]}</span>
          </div>
        ))}
      </div>

      <div className="grid2 dash">
        <div>
          <div className="glass flush">
            <div className="tablewrap">
              <table aria-label="Invitations. Select a row to see its email thread.">
                <thead><tr><th scope="col">Invite</th><th scope="col">Creator</th><th scope="col">Std / Max</th><th scope="col">Fee</th><th scope="col">Status</th></tr></thead>
                <tbody>
                  {invitations.map((i) => {
                    const on = sel === i.id;
                    return (
                      <tr
                        key={i.id}
                        className={`clickable ${on ? "sel" : ""}`}
                        tabIndex={0}
                        aria-selected={on}
                        onClick={() => setSel(on ? null : i.id)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(on ? null : i.id); } }}
                      >
                        <td><b className="num">{i.invite_id}</b></td>
                        <td>{i.creator_name}<div className="sub">{i.creator_email}</div></td>
                        <td className="money">{inr(i.standard_fee)}<div className="sub">max {inr(i.max_fee)}</div></td>
                        <td className="money">{i.status === "CONFIRMED" ? <b>{inr(i.agreed_fee)}</b> : i.state === "final" ? <span className="sub">—</span> : <>{inr(i.current_offer)}<div className="sub">on offer</div></>}</td>
                        <td>
                          <span className={`pill ${i.status || "PENDING"}`}>{LABEL[i.status || "PENDING"]}</span>
                          <div className="reason">
                            {i.outcome_reason || [i.clarification_asked && "asked to clarify", i.countered_with_max && "final offer made", i.reminder_sent && "reminded"].filter(Boolean).join(" · ") || "awaiting reply"}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <h2 className="section">Summary for the manager</h2>
          <div className="terminal" aria-label="Summary lines">
            <button className="copy" onClick={copySummary}>{copied ? "Copied ✓" : "Copy"}</button>
            {summary.map((l, idx) => {
              const st = l.split("|")[1]?.trim() || "";
              return <span className="ln" key={l} style={{ animationDelay: `${idx * 0.05}s` }}><span className={`k-${st}`}>{l}</span></span>;
            })}
          </div>
          <p className="sub" style={{ marginTop: 10 }}>
            {campaign.summary_sent_at
              ? `“Creator outreach summary” emailed to the manager at ${time(campaign.summary_sent_at)}.`
              : "Emailed automatically once every invitation is settled (within 2 hours of upload)."}
          </p>
        </div>

        <aside className="glass card" aria-labelledby="thread-h">
          <h2 id="thread-h">{selected ? <>{selected.invite_id} · {selected.creator_name}</> : "Manager inbox"}</h2>
          {!selected && <p className="sub" style={{ marginTop: -6, marginBottom: 12 }}>Select an invitation to see its full email thread.</p>}
          <div className="thread" aria-live="polite" ref={threadRef} tabIndex={0} aria-label="Email thread">
            {thread.map((m) => <Msg key={m.id} m={m} />)}
            {!thread.length && <p className="empty">Nothing here yet.</p>}
          </div>
          {selected && selected.state !== "final" && (
            <div style={{ marginTop: 16 }}>
              <label htmlFor="sim" style={{ fontWeight: 600, fontSize: 14 }}>Simulate a creator reply</label>
              <div className="sub">For testing. Real replies arrive by email.</div>
              <div className="chips">
                {SAMPLES.map((s) => (
                  <button type="button" key={s} className="chip" onClick={() => setReply(s)} title={s}>
                    {s.length > 30 ? s.slice(0, 30) + "…" : s}
                  </button>
                ))}
              </div>
              <textarea id="sim" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Type what the creator replied…" />
              <button className="btn sm" disabled={busy || !reply.trim()} onClick={() => send(reply)} style={{ marginTop: 10 }} aria-busy={busy}>
                {busy ? <><span className="spin" aria-hidden="true" /> Reading reply…</> : "Send as creator"}
              </button>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function Msg({ m }: { m: Message }) {
  const mgr = m.kind === "escalation" || m.kind === "summary" || m.kind === "file_error";
  const ai = m.ai as { intent?: string; fee?: number | null; asks_exclusivity?: boolean; asks_usage_rights?: boolean; summary?: string; source?: string; note?: string } | null;
  return (
    <article className={`msg ${m.direction} ${mgr ? "mgr" : ""}`}>
      <div className="meta">
        <span>{m.direction === "in" ? `From ${m.from_email}` : `To ${m.to_email}`}</span>
        <span className="num">{time(m.created_at)} · {m.kind}{m.delivery && m.direction === "out" ? ` · ${m.delivery}` : ""}</span>
      </div>
      {m.subject && <div className="subj">{m.subject}</div>}
      <div className="body">{m.body}</div>
      {ai && (ai.intent || ai.note) && (
        <div className="ai">
          {ai.note ? ai.note : (
            <>✦ AI read: <b>{ai.intent}</b>{ai.fee ? ` · fee ₹${ai.fee.toLocaleString("en-IN")}` : ""}{ai.asks_exclusivity ? " · exclusivity" : ""}{ai.asks_usage_rights ? " · usage rights" : ""}{ai.source === "fallback" ? " · (backup rules)" : ""}{ai.summary ? ` · ${ai.summary}` : ""}</>
          )}
        </div>
      )}
    </article>
  );
}
