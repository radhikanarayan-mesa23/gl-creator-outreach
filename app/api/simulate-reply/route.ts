import { NextRequest } from "next/server";
import { getRepo } from "@/lib/db";
import { handleReply } from "@/lib/engine";
import { corsPreflight, json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const OPTIONS = corsPreflight;

/**
 * Test helper: feed a creator reply without sending a real email.
 * Body: { invitation_id, text } or { campaign_id, invite_id, text }
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { invitation_id?: string; campaign_id?: string; invite_id?: string; text?: string } | null;
    if (!body) return json({ ok: false, error: "Body must be JSON: { invitation_id, text }" }, 400);
    const text = (body.text || "").toString();
    if (!text.trim()) return json({ ok: false, error: "Reply text is empty" }, 400);
    let invitationId = body.invitation_id;
    if (!invitationId && body.campaign_id && body.invite_id) {
      const invs = await getRepo().listInvitations(body.campaign_id);
      invitationId = invs.find((i) => i.invite_id.toLowerCase() === body.invite_id!.toLowerCase())?.id;
    }
    if (!invitationId) return json({ ok: false, error: "Invitation not found" }, 404);
    const result = await handleReply(invitationId, text, { subject: "(simulated reply)" });
    return json(result, result.ok ? 200 : 404);
  } catch (err) {
    return json({ ok: false, error: (err as Error).message }, 500);
  }
}
