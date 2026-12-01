import ExcelJS from "exceljs";
import type { CreatorRow, InvitationRow } from "./types";

/**
 * PROCESSING step: read the roster workbook and check it makes sense
 * before anything is sent to creators. Pure code, no AI.
 */

export const CREATOR_COLUMNS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"] as const;
export const INVITATION_COLUMNS = [
  "invite_id",
  "creator_id",
  "campaign",
  "deliverables",
  "post_deadline",
  "manager_email",
] as const;

const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]{2,}$/;
export const isEmail = (s: string) => EMAIL_RE.test(s.trim());

export interface ParsedRoster {
  creators: CreatorRow[];
  invitations: InvitationRow[];
}

export interface RosterResult {
  ok: boolean;
  errors: string[];
  roster: ParsedRoster | null;
  /** Manager emails we found (valid ones), so we can tell them about file problems. */
  managerEmails: string[];
}

type RawRow = Record<string, unknown>;

function normHeader(h: unknown): string {
  return String(cellText(h)).trim().toLowerCase().replace(/[\s\-]+/g, "_");
}

/** Turn any exceljs cell value into plain text. */
export function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return cellText(o.result); // formula
    if ("text" in o) return cellText(o.text); // hyperlink (e.g. mailto)
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join("");
    if ("error" in o) return "";
    return "";
  }
  return String(v).trim();
}

/** Parse a fee like 12000, "12,000", "₹12000", "12k". Returns null if not a positive number. */
export function parseFee(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const s = cellText(v).toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, "");
  if (!s) return null;
  const k = s.match(/^(\d+(?:\.\d+)?)k$/);
  if (k) return Math.round(parseFloat(k[1]) * 1000);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(parseFloat(s));
  return n > 0 ? n : null;
}

function findSheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
  return wb.worksheets.find((w) => w.name.trim().toLowerCase() === name);
}

function readRows(ws: ExcelJS.Worksheet): { headers: string[]; rows: RawRow[] } {
  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col] = normHeader(cell.value);
  });
  const rows: RawRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, idx) => {
    if (idx === 1) return;
    const r: RawRow = { __row: idx };
    let any = false;
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      const h = headers[col];
      if (!h) return;
      r[h] = cell.value;
      if (cellText(cell.value) !== "") any = true;
    });
    if (any) rows.push(r);
  });
  return { headers: headers.filter(Boolean), rows };
}

export async function parseRosterBuffer(buf: ArrayBuffer | Buffer): Promise<RosterResult> {
  const wb = new ExcelJS.Workbook();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wb.xlsx.load(buf as any);
  } catch {
    return {
      ok: false,
      errors: ["The file could not be read as an Excel (.xlsx) workbook. Please upload the roster using the Petalpost template."],
      roster: null,
      managerEmails: [],
    };
  }

  const errors: string[] = [];
  const cSheet = findSheet(wb, "creators");
  const iSheet = findSheet(wb, "invitations");
  if (!cSheet) errors.push('Missing sheet "Creators". The roster must have a Creators sheet listing every creator.');
  if (!iSheet) errors.push('Missing sheet "Invitations". The roster must have an Invitations sheet for this campaign.');

  const creatorsRaw = cSheet ? readRows(cSheet) : { headers: [], rows: [] };
  const invRaw = iSheet ? readRows(iSheet) : { headers: [], rows: [] };

  const toObj = <K extends string>(rows: RawRow[], cols: readonly K[]) =>
    rows.map((r) => {
      const o: Record<string, unknown> = { __row: r.__row };
      for (const c of cols) o[c] = r[c];
      return o;
    });

  const creatorsObjs = toObj(creatorsRaw.rows, CREATOR_COLUMNS);
  const invObjs = toObj(invRaw.rows, INVITATION_COLUMNS);

  // Manager emails we can use to report problems even if the file is broken.
  const managerEmails = Array.from(
    new Set(invObjs.map((r) => cellText(r.manager_email)).filter((e) => isEmail(e)).map((e) => e.toLowerCase()))
  );

  if (cSheet) {
    const missing = CREATOR_COLUMNS.filter((c) => !creatorsRaw.headers.includes(c));
    if (missing.length) errors.push(`Creators sheet is missing column(s): ${missing.join(", ")}.`);
  }
  if (iSheet) {
    const missing = INVITATION_COLUMNS.filter((c) => !invRaw.headers.includes(c));
    if (missing.length) errors.push(`Invitations sheet is missing column(s): ${missing.join(", ")}.`);
  }
  if (errors.length) return { ok: false, errors, roster: null, managerEmails };

  return validateRows(creatorsObjs, invObjs, managerEmails);
}

/** Validate already-tabular data (also used for JSON uploads). */
export function validateRows(
  creatorsObjs: Record<string, unknown>[],
  invObjs: Record<string, unknown>[],
  managerEmails: string[] = []
): RosterResult {
  const errors: string[] = [];
  const creators: CreatorRow[] = [];
  const invitations: InvitationRow[] = [];
  const where = (sheet: string, r: Record<string, unknown>, i: number) =>
    r.__row ? `${sheet} row ${r.__row}` : `${sheet} entry ${i + 1}`;

  if (creatorsObjs.length === 0) errors.push("The Creators sheet has no creators.");
  if (invObjs.length === 0) errors.push("The Invitations sheet has no invitations.");

  const seenCreator = new Set<string>();
  creatorsObjs.forEach((r, i) => {
    const id = cellText(r.creator_id);
    const name = cellText(r.name);
    const email = cellText(r.email);
    const at = where("Creators", r, i);
    const label = id ? `creator ${id}${name ? ` (${name})` : ""}` : at;
    if (!id) errors.push(`${at}: creator_id is missing.`);
    else if (seenCreator.has(id.toLowerCase())) errors.push(`${at}: creator_id ${id} appears more than once.`);
    seenCreator.add(id.toLowerCase());
    if (!email) errors.push(`${label} has no email address.`);
    else if (!isEmail(email)) errors.push(`${label} has an invalid email address: "${email}".`);
    const std = parseFee(r.standard_fee);
    const max = parseFee(r.max_fee);
    if (std === null) errors.push(`${label} has a missing or invalid standard_fee.`);
    if (max === null) errors.push(`${label} has a missing or invalid max_fee.`);
    if (std !== null && max !== null && max < std)
      errors.push(`${label}: max_fee (${max}) is lower than standard_fee (${std}).`);
    creators.push({ creator_id: id, name, email, niche: cellText(r.niche), standard_fee: std ?? 0, max_fee: max ?? 0 });
  });

  const byId = new Map(creators.filter((c) => c.creator_id).map((c) => [c.creator_id.toLowerCase(), c]));
  const seenInvite = new Set<string>();
  invObjs.forEach((r, i) => {
    const inviteId = cellText(r.invite_id);
    const creatorId = cellText(r.creator_id);
    const mgr = cellText(r.manager_email);
    const at = where("Invitations", r, i);
    const label = inviteId || at;
    if (!inviteId) errors.push(`${at}: invite_id is missing.`);
    else if (seenInvite.has(inviteId.toLowerCase())) errors.push(`${at}: invite_id ${inviteId} appears more than once.`);
    seenInvite.add(inviteId.toLowerCase());
    if (!creatorId) errors.push(`${label}: creator_id is missing.`);
    else if (!byId.has(creatorId.toLowerCase()))
      errors.push(`${label} is for creator ${creatorId}, who is not on the Creators sheet.`);
    if (!mgr) errors.push(`${label} has no manager email.`);
    else if (!isEmail(mgr)) errors.push(`${label} has an invalid manager email: "${mgr}".`);
    invitations.push({
      invite_id: inviteId,
      creator_id: creatorId,
      campaign: cellText(r.campaign),
      deliverables: cellText(r.deliverables),
      post_deadline: cellText(r.post_deadline),
      manager_email: mgr,
    });
  });

  if (errors.length) return { ok: false, errors, roster: null, managerEmails };
  return { ok: true, errors: [], roster: { creators, invitations }, managerEmails };
}
