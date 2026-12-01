import { NextRequest } from "next/server";
import { campaignView } from "@/lib/engine";
import { corsPreflight, json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = corsPreflight;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, error: "Invalid campaign id" }, 400);
    const view = await campaignView(id);
    if (!view) return json({ ok: false, error: "Campaign not found" }, 404);
    if (req.nextUrl.searchParams.get("format") === "text") {
      return new Response(view.summary.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    return json({ ok: true, ...view });
  } catch (err) {
    return json({ ok: false, error: (err as Error).message }, 500);
  }
}
