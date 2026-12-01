import { overview, systemChecks } from "@/lib/status";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Everything the status dashboard shows: system checks plus campaign numbers. */
export async function GET() {
  try {
    const [checks, data] = await Promise.all([systemChecks(), overview(10)]);
    return json({ ok: true, now: new Date().toISOString(), checks, ...data });
  } catch (err) {
    return json({ ok: false, error: (err as Error).message }, 500);
  }
}
