"use client";
import { useCallback, useEffect, useState } from "react";

type Level = "ok" | "warn" | "bad" | "off";
interface Check { key: string; label: string; level: Level; value: string; detail: string }
interface Camp { id: string; created_at: string; name: string; file: string | null; status: string; total: number; settled: number; confirmed: number; declined: number; escalated: number; unreplied: number; pending: number }
interface Attn { when: string; campaign_id: string; invite: string; creator: string; to: string; what: string; detail: string }
interface Data {
  ok: boolean;
  now: string;
  checks: Check[];
  totals: { campaigns: number; invitations: number; CONFIRMED: number; DECLINED: number; ESCALATED: number; NO_RESPONSE: number; PENDING: number };
  emails: { sent: number; failed: number; bounced: number; replies: number };
  campaigns: Camp[];
  attention: Attn[];
  error?: string;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const LEVEL: Record<Level, string> = { ok: "Working", warn: "Using backup", bad: "Not working", off: "Off" };
const PILL: Record<Level, string> = { ok: "CONFIRMED", warn: "ESCALATED", bad: "DECLINED", off: "NO_RESPONSE" };

export default function StatusView() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/status", { cache: "no-store" });
      const j = (await r.json()) as Data;
      if (!j.ok) throw new Error(j.error || "Could not load status");
      setD(j);
      setErr("");
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  async function refresh() {
    setBusy(true);
    await fetch("/api/tick", { method: "POST" }).catch(() => {});
    await load();
    setBusy(false);
  }

  const worst: Level = !d ? "off" : d.checks.some((c) => c.level === "bad") ? "bad" : d.checks.some((c) => c.level === "warn") ? "warn" : "ok";
  const headline = worst === "ok" ? "Everything is working" : worst === "warn" ? "Working, on a backup" : "Needs attention";

  return (
    <>
      <div className="dash-head">
        <div>
          <span className={`pill ${PILL[worst]}`}>{d ? headline : "Checking…"}</span>
          <h1>Status</h1>
          <p className="sub">{d ? `Updated ${when(d.now)}` : "Loading"} · refreshes every 10s</p>
        </div>
        <div className="row">
          <button className="btn ghost sm" onClick={refresh} disabled={busy} aria-busy={busy}>{busy ? "Checking replies…" : "Check replies now"}</button>
        </div>
      </div>

      {err && <div className="alert err" role="alert"><b>{err}</b></div>}

      {d && (
        <>
          <section aria-labelledby="sys-h">
            <h2 className="section" id="sys-h">System</h2>
            <div className="stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
              {d.checks.map((c) => (
                <div className="glass stat" key={c.key}>
                  <span className={`pill ${PILL[c.level]}`}>{LEVEL[c.level]}</span>
                  <h3 style={{ margin: "14px 0 2px", fontSize: 16 }}>{c.label}</h3>
                  <b style={{ fontSize: 22, letterSpacing: "-0.02em", marginBottom: 8 }}>{c.value}</b>
                  <span className="sub">{c.detail}</span>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="num-h">
            <h2 className="section" id="num-h">Across the last {d.totals.campaigns} uploads</h2>
            <div className="stats" role="status" aria-label="Invitation counts">
              {([["CONFIRMED", "Confirmed", d.totals.CONFIRMED], ["DECLINED", "Declined", d.totals.DECLINED], ["ESCALATED", "Escalated", d.totals.ESCALATED], ["NO_RESPONSE", "Unreplied", d.totals.NO_RESPONSE], ["PENDING", "Awaiting reply", d.totals.PENDING]] as const).map(([k, label, n]) => (
                <div className="glass stat" key={k}>
                  <b>{n}</b>
                  <span className={`pill ${k}`}>{label}</span>
                </div>
              ))}
            </div>
            <p className="sub" style={{ marginBottom: 24 }}>
              {d.totals.invitations} invitations · {d.emails.sent} emails sent · {d.emails.replies} replies received
              {d.emails.failed ? ` · ${d.emails.failed} failed to send` : ""}
              {d.emails.bounced ? ` · ${d.emails.bounced} bounced` : ""}
            </p>
          </section>

          {d.attention.length > 0 && (
            <section aria-labelledby="att-h">
              <h2 className="section" id="att-h">Needs attention</h2>
              <div className="glass flush">
                <div className="tablewrap">
                  <table>
                    <thead><tr><th scope="col">When</th><th scope="col">Creator</th><th scope="col">Issue</th><th scope="col">Detail</th></tr></thead>
                    <tbody>
                      {d.attention.map((a, i) => (
                        <tr key={i}>
                          <td className="num">{when(a.when)}</td>
                          <td>{a.creator}<div className="sub">{a.invite} · {a.to}</div></td>
                          <td><span className={`pill ${a.what === "Needs your decision" ? "ESCALATED" : "DECLINED"}`}>{a.what}</span></td>
                          <td className="sub" style={{ maxWidth: 420, whiteSpace: "normal" }}>{a.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          <section aria-labelledby="camp-h">
            <h2 className="section" id="camp-h" style={{ marginTop: 28 }}>Uploads</h2>
            <div className="glass flush">
              <div className="tablewrap">
                <table>
                  <thead><tr><th scope="col">Uploaded</th><th scope="col">Campaign</th><th scope="col">Progress</th><th scope="col">Outcomes</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead>
                  <tbody>
                    {d.campaigns.length === 0 && <tr><td colSpan={6} className="sub">No uploads yet.</td></tr>}
                    {d.campaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="num">{when(c.created_at)}</td>
                        <td>{c.name}<div className="sub">{c.file || ""}</div></td>
                        <td className="num"><b>{c.settled}/{c.total}</b> settled</td>
                        <td className="sub">
                          {[c.confirmed && `${c.confirmed} confirmed`, c.declined && `${c.declined} declined`, c.escalated && `${c.escalated} escalated`, c.unreplied && `${c.unreplied} unreplied`, c.pending && `${c.pending} waiting`].filter(Boolean).join(" · ") || "-"}
                        </td>
                        <td><span className={`pill ${c.status}`}>{c.status === "active" ? "Live" : c.status === "completed" ? "Settled" : c.status}</span></td>
                        <td style={{ textAlign: "right" }}><a href={`/campaigns/${c.id}`}>Open →</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}
