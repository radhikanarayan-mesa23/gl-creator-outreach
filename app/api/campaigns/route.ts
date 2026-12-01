import { NextRequest } from "next/server";
import { getRepo } from "@/lib/db";
import { parseRosterBuffer, validateRows, isEmail, cellText } from "@/lib/roster";
import { reportFileProblem, startCampaign } from "@/lib/engine";
import { emailMode } from "@/lib/email";
import { corsPreflight, json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const OPTIONS = corsPreflight;

/** List recent campaigns. */
export async function GET() {
  try {
    const campaigns = await getRepo().listCampaigns(25);
    return json({ ok: true, campaigns });
  } catch (err) {
    return json({ ok: false, error: (err as Error).message }, 500);
  }
}

/**
 * TRIGGER: the manager uploads the roster.
 * Accepts: multipart/form-data with an .xlsx file (any field name, "file" preferred),
 * a raw .xlsx request body, or JSON { creators: [...], invitations: [...] }.
 */
export async function POST(req: NextRequest) {
  try {
    const ctype = (req.headers.get("content-type") || "").toLowerCase();
    let result;
    let fileName: string | null = null;

    if (ctype.includes("multipart/form-data")) {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return json({ ok: false, errors: ["Could not read the upload. Send the roster as a file field named \"file\"."], sent_to_creators: 0 }, 400);
      }
      const entry = (form.get("file") as File | null) || ([...form.values()].find((v) => typeof v === "object") as File | undefined) || null;
      if (!entry || typeof entry === "string") {
        return json({ ok: false, errors: ["No file was uploaded. Attach the roster .xlsx as a form field named \"file\"."], sent_to_creators: 0 }, 400);
      }
      fileName = entry.name || "roster.xlsx";
      const buf = await entry.arrayBuffer();
      if (buf.byteLength === 0) return json({ ok: false, errors: ["The uploaded file is empty."], sent_to_creators: 0 }, 400);
      result = await parseRosterBuffer(buf);
    } else if (ctype.includes("application/json")) {
      let body: { creators?: unknown; invitations?: unknown; Creators?: unknown; Invitations?: unknown };
      try {
        body = await req.json();
      } catch {
        return json({ ok: false, errors: ["The request body is not valid JSON."], sent_to_creators: 0 }, 400);
      }
      const creators = body.creators ?? body.Creators;
      const invitations = body.invitations ?? body.Invitations;
      const errors: string[] = [];
      if (!Array.isArray(creators)) errors.push('Missing sheet "Creators" (expected a "creators" array).');
      if (!Array.isArray(invitations)) errors.push('Missing sheet "Invitations" (expected an "invitations" array).');
      const invArr = Array.isArray(invitations) ? (invitations as Record<string, unknown>[]) : [];
      const mgrs = Array.from(new Set(invArr.map((r) => cellText(r?.manager_email)).filter(isEmail).map((e) => e.toLowerCase())));
      result = errors.length
        ? { ok: false, errors, roster: null, managerEmails: mgrs }
        : validateRows(creators as Record<string, unknown>[], invArr, mgrs);
      fileName = "roster.json";
    } else {
      const buf = await req.arrayBuffer();
      if (!buf.byteLength) {
        return json({ ok: false, errors: ["No file was uploaded. POST the roster .xlsx as multipart/form-data (field \"file\")."], sent_to_creators: 0 }, 400);
      }
      fileName = req.headers.get("x-file-name") || "roster.xlsx";
      result = await parseRosterBuffer(buf);
    }

    if (!result.ok || !result.roster) {
      const campaign = await reportFileProblem(result.errors, result.managerEmails, fileName);
      return json(
        {
          ok: false,
          status: "rejected",
          campaign_id: campaign.id,
          errors: result.errors,
          manager_notified: result.managerEmails,
          sent_to_creators: 0,
          message: "The roster has problems. Nothing was sent to creators.",
        },
        400
      );
    }

    const { campaign, invitations, failed } = await startCampaign(result.roster, fileName);
    return json(
      {
        ok: true,
        status: "active",
        campaign_id: campaign.id,
        email_mode: emailMode(),
        sent_to_creators: invitations.length - failed.length,
        delivery_failures: failed,
        invitations: invitations.map((i) => ({
          invite_id: i.invite_id,
          creator: i.creator_name,
          email: i.creator_email,
          offer: i.standard_fee,
          status: "PENDING",
        })),
        dashboard: `/campaigns/${campaign.id}`,
        message: failed.length ? `Sent to ${invitations.length - failed.length} of ${invitations.length} creator(s). ${failed.length} could not be delivered: ${failed[0].error}` : `Invites sent to ${invitations.length} creator(s). The manager gets one summary email when every invitation is settled.`,
      },
      201
    );
  } catch (err) {
    console.error(err);
    return json({ ok: false, errors: ["Something went wrong while processing the roster: " + (err as Error).message], sent_to_creators: 0 }, 500);
  }
}
