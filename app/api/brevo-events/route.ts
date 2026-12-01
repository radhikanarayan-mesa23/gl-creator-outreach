import { NextRequest } from "next/server";
import { handleDeliveryFailure } from "@/lib/engine";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Brevo transactional webhook. Register it in Brevo (Transactional > Settings > Webhook) for:
 * hard bounce, blocked, invalid email, error (and soft bounce, which is only recorded).
 * Optional shared secret: set BREVO_WEBHOOK_TOKEN and add ?token=... to the URL.
 */
export async function POST(req: NextRequest) {
  try {
    const want = process.env.BREVO_WEBHOOK_TOKEN;
    if (want && req.nextUrl.searchParams.get("token") !== want) return json({ ok: false, error: "Bad token" }, 401);
    const ev = (await req.json().catch(() => null)) as { event?: string; email?: string; subject?: string; reason?: string } | null;
    if (!ev?.event || !ev.email) return json({ ok: true, ignored: true });
    const result = await handleDeliveryFailure(ev.event, ev.email, ev.subject || "", ev.reason || "");
    return json({ ok: true, result });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: (err as Error).message }, 500);
  }
}
