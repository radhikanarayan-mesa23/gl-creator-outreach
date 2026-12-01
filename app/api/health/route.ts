import { NextRequest } from "next/server";
import { emailMode } from "@/lib/email";
import { timers } from "@/lib/engine";
import { json, resendKey } from "@/lib/http";
import { FALLBACK_MODELS, GEMINI_MODEL } from "@/lib/ai";
import { dbUrl } from "@/lib/db";
import { gmailCheck, gmailConfigured } from "@/lib/gmail";

export const dynamic = "force-dynamic";

/** Mode check. ?deep=1 also checks connectivity to Resend and OpenRouter (no secrets returned). */
export async function GET(req: NextRequest) {
  const out: Record<string, unknown> = {
    ok: true,
    email_mode: emailMode(),
    email_from: process.env.EMAIL_FROM || null,
    inbound_domain: process.env.INBOUND_DOMAIN || null,
    ai: process.env.GEMINI_API_KEY ? `gemini:${GEMINI_MODEL()}` : process.env.OPENROUTER_API_KEY ? `openrouter:${process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini"}` : "fallback-rules",
    database: dbUrl() ? "neon" : "memory",
    timers_minutes: timers(),
  };
  out.gmail = gmailConfigured() ? ((await gmailCheck()) ?? "ok") : "not configured";
  if (req.nextUrl.searchParams.get("deep") === "1") {
    if (resendKey()) {
      try {
        const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${resendKey()}` } });
        const d = (await r.json()) as { data?: { name: string; status: string; capabilities?: unknown; region?: string }[]; message?: string };
        out.resend = r.ok ? (d.data || []).map((x) => ({ name: x.name, status: x.status, capabilities: x.capabilities })) : { error: d.message || r.status };
      } catch (e) {
        out.resend = { error: (e as Error).message };
      }
    }
    const emailId = req.nextUrl.searchParams.get("email");
    if (emailId && /^[0-9a-f-]{36}$/i.test(emailId) && resendKey()) {
      const r = await fetch(`https://api.resend.com/emails/${emailId}`, { headers: { Authorization: `Bearer ${resendKey()}` } });
      const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      out.email_status = { http: r.status, last_event: d.last_event, to: d.to, from: d.from, created_at: d.created_at, message: d.message };
    }
    if (process.env.OPENROUTER_API_KEY) {
      try {
        const r = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` } });
        const m = await fetch("https://openrouter.ai/api/v1/models");
        const ids = new Set(((await m.json()) as { data?: { id: string }[] }).data?.map((x) => x.id) || []);
        const want = [process.env.OPENROUTER_MODEL || "", ...FALLBACK_MODELS].filter(Boolean);
        out.openrouter = { key: r.ok ? "ok" : `HTTP ${r.status}`, models: Object.fromEntries(want.map((w) => [w, ids.has(w)])) };
      } catch (e) {
        out.openrouter = { error: (e as Error).message };
      }
    }
  }
  return json(out);
}
