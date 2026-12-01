import { tick } from "@/lib/engine";
import { pollReceived } from "@/lib/inbound";
import { pollGmail } from "@/lib/gmail";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Runs every minute (an external pinger; see README) and whenever the dashboard is open. Idempotent. */
async function run() {
  try {
    const inbound = await pollReceived().catch((e) => [{ ok: false, error: (e as Error).message }]);
    const gmail = await pollGmail().catch((e) => [{ ok: false, error: (e as Error).message }]);
    const report = await tick();
    return json({ ok: true, report, inbound_processed: inbound.length, gmail_processed: gmail.length });
  } catch (err) {
    return json({ ok: false, error: (err as Error).message }, 500);
  }
}
export const GET = run;
export const POST = run;
