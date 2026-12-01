import { NextRequest } from "next/server";
import { processReceivedEmail } from "@/lib/inbound";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Resend "email.received" webhook. The payload only carries metadata, so we
 * re-fetch the email from Resend by id (which also means a forged webhook
 * cannot inject fake replies).
 */
export async function POST(req: NextRequest) {
  try {
    const event = (await req.json().catch(() => null)) as { type?: string; data?: { email_id?: string; id?: string; from?: string; to?: string[]; subject?: string } } | null;
    if (!event || event.type !== "email.received") return json({ ok: true, ignored: true });
    const id = event.data?.email_id || event.data?.id;
    if (!id) return json({ ok: false, error: "No email id" }, 400);
    const result = await processReceivedEmail(id, { from: event.data?.from, to: event.data?.to, subject: event.data?.subject });
    return json({ ok: true, result });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: (err as Error).message }, 500);
  }
}
