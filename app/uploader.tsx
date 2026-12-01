"use client";
import { useState } from "react";

type Resp = {
  ok: boolean;
  campaign_id?: string;
  errors?: string[];
  message?: string;
  manager_notified?: string[];
  sent_to_creators?: number;
  email_mode?: string;
};

export default function Uploader() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resp, setResp] = useState<Resp | null>(null);

  function pick(f: File | null | undefined) {
    setFile(f || null);
    setResp(null);
  }

  async function submit() {
    if (!file) return;
    setBusy(true);
    setResp(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/campaigns", { method: "POST", body: fd });
      const data = (await r.json().catch(() => ({ ok: false, errors: ["Unexpected server response."] }))) as Resp;
      setResp(data);
      if (data.ok && data.campaign_id) setTimeout(() => (window.location.href = `/campaigns/${data.campaign_id}`), 1100);
    } catch (e) {
      setResp({ ok: false, errors: ["Upload failed: " + (e as Error).message] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 id="up-h">Upload the campaign roster</h2>
      <label
        className={`drop ${over ? "over" : ""} ${file ? "has" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}
      >
        <input
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-describedby="drop-help"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <div className="ico" aria-hidden="true">{file ? "✓" : "↑"}</div>
        {file ? (
          <>
            <b>Ready to send</b>
            <span className="file-chip">{file.name} · {(file.size / 1024).toFixed(1)} KB</span>
          </>
        ) : (
          <>
            <b>Drop the roster .xlsx here</b>
            <span id="drop-help" className="muted">or click to choose · Creators + Invitations sheets</span>
          </>
        )}
      </label>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn upload" disabled={!file || busy} onClick={submit} aria-busy={busy}>
          {busy ? (
            <><span className="spin" aria-hidden="true" /> Checking &amp; sending…</>
          ) : (
            <>Start Outreach <span className="arr" aria-hidden="true">→</span></>
          )}
        </button>
        <a href="/GL_Input_Template.xlsx" className="btn ghost sm" download>Download template</a>
      </div>
      <div aria-live="polite" role="status">
        {resp && !resp.ok && (
          <div className="alert err shake">
            <b>{resp.message || "The roster could not be processed."}</b>
            <ul>{(resp.errors || []).map((e, i) => <li key={i}>{e}</li>)}</ul>
            {resp.manager_notified && resp.manager_notified.length > 0 && (
              <div className="sub" style={{ marginTop: 8 }}>Also emailed to: {resp.manager_notified.join(", ")}</div>
            )}
          </div>
        )}
        {resp && resp.ok && (
          <div className="alert ok">
            <b>{resp.message}</b>
            {resp.email_mode === "mock" && <div className="sub">Mock email mode: emails are logged, not sent.</div>}
            <div className="sub">Opening the live campaign dashboard…</div>
          </div>
        )}
      </div>
    </div>
  );
}
