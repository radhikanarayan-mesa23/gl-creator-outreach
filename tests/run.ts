/* Local test suite: in-memory DB, mock email, rule-based AI fallback (unless OPENROUTER_API_KEY is set).
   Run: npm test */
import ExcelJS from "exceljs";
import assert from "node:assert/strict";
import { MemoryRepo, setRepo } from "../lib/db";
import { parseRosterBuffer } from "../lib/roster";
import { startCampaign, handleDeliveryFailure, handleReply, tick, campaignView, reportFileProblem } from "../lib/engine";
import { extractFee } from "../lib/ai";

delete process.env.RESEND_API_KEY;
delete process.env.DATABASE_URL;
delete process.env.DATABASE_POSTGRES_URL;
delete process.env.POSTGRES_URL;

type Sheet = { name: string; rows: unknown[][] };
async function book(sheets: Sheet[]) {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name);
    s.rows.forEach((r) => ws.addRow(r));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
const creators = [
  CH,
  ["C001", "Riya Kapoor", "riya@example.com", "Skincare", 10000, 14000],
  ["C002", "Aman Shah", "aman@example.com", "Lifestyle", 8000, 10000],
  ["C003", "Neha Rao", "neha@example.com", "Beauty", 12000, 15000],
  ["C004", "Kabir Mehta", "kabir@example.com", "Wellness", 9000, 11000],
  ["C005", "Isha Jain", "isha@example.com", "Skincare", 7000, 9000],
  ["C006", "Tara Das", "tara@example.com", "Skincare", 6000, 8000],
];
const inv = (id: string, c: string) => [id, c, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"];

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log("✓", name);
  } catch (e) {
    console.log("✗", name, "\n   ", (e as Error).message);
    process.exitCode = 1;
  }
}

(async () => {
  console.log("fee extraction:", extractFee("I have 80k followers, my rate is 20,000"), extractFee("15k please"));
  assert.equal(extractFee("I have 80k followers, my rate is 20,000"), 20000);

  await test("valid template parses", async () => {
    const r = await parseRosterBuffer(await book([{ name: "Creators", rows: creators }, { name: "Invitations", rows: [IH, inv("INV-001", "C001")] }]));
    assert.ok(r.ok, r.errors.join("; "));
  });

  const bad: [string, Sheet[], RegExp][] = [
    ["missing Invitations sheet", [{ name: "Creators", rows: creators }], /Missing sheet "Invitations"/],
    ["creator not on list", [{ name: "Creators", rows: creators }, { name: "Invitations", rows: [IH, inv("INV-001", "C999")] }], /not on the Creators sheet/],
    ["creator with no email", [{ name: "Creators", rows: [CH, ["C001", "Riya", "", "Skincare", 10000, 14000]] }, { name: "Invitations", rows: [IH, inv("INV-001", "C001")] }], /no email/],
    ["invitation with no manager email", [{ name: "Creators", rows: creators }, { name: "Invitations", rows: [IH, ["INV-001", "C001", "X", "Y", "2026-12-15", ""]] }], /no manager email/],
    ["empty workbook data", [{ name: "Creators", rows: [CH] }, { name: "Invitations", rows: [IH] }], /no creators/],
  ];
  for (const [name, sheets, re] of bad) {
    await test(`rejects: ${name}`, async () => {
      const r = await parseRosterBuffer(await book(sheets));
      assert.equal(r.ok, false);
      assert.match(r.errors.join(" | "), re);
    });
  }
  await test("rejects: not an xlsx", async () => {
    const r = await parseRosterBuffer(Buffer.from("hello,world"));
    assert.equal(r.ok, false);
  });
  await test("file problem emails manager, nothing to creators", async () => {
    const repo = new MemoryRepo();
    setRepo(repo);
    const r = await parseRosterBuffer(await book([{ name: "Creators", rows: creators }, { name: "Invitations", rows: [IH, inv("INV-001", "C999")] }]));
    await reportFileProblem(r.errors, r.managerEmails, "bad.xlsx");
    assert.equal(repo.messages.length, 1);
    assert.equal(repo.messages[0].to_email, "manager@example.com");
  });

  await test("full negotiation flow + summary", async () => {
    const repo = new MemoryRepo();
    setRepo(repo);
    const r = await parseRosterBuffer(
      await book([
        { name: "Creators", rows: creators },
        { name: "Invitations", rows: [IH, inv("INV-001", "C001"), inv("INV-002", "C002"), inv("INV-003", "C003"), inv("INV-004", "C004"), inv("INV-005", "C005"), inv("INV-006", "C006")] },
      ])
    );
    assert.ok(r.ok);
    const { campaign, invitations } = await startCampaign(r.roster!, "t.xlsx");
    assert.equal(repo.messages.filter((m) => m.kind === "offer").length, 6);
    assert.ok(repo.messages.every((m) => m.subject!.includes("[INV-")));
    const id = (x: string) => invitations.find((i) => i.invite_id === x)!.id;

    // INV-001: asks 12000 (within max) -> confirmed 12000
    let res = await handleReply(id("INV-001"), "I'd do it for 12000");
    assert.equal(res.status, "CONFIRMED");
    // INV-002: decline
    res = await handleReply(id("INV-002"), "Not interested, thanks.");
    assert.equal(res.status, "DECLINED");
    // INV-003: asks 25000 > max -> counter at max, then insists -> polite no
    res = await handleReply(id("INV-003"), "My rate is 25000, I have 200k followers.");
    assert.equal(res.state, "awaiting_reply");
    res = await handleReply(id("INV-003"), "No, I need 25000 minimum, another brand pays that.");
    assert.equal(res.status, "DECLINED");
    // INV-004: exclusivity -> escalated
    res = await handleReply(id("INV-004"), "Yes, but I want exclusivity for 3 months.");
    assert.equal(res.status, "ESCALATED");
    assert.ok(repo.messages.some((m) => m.subject === "ESCALATION [INV-004]" && m.to_email === "manager@example.com"));
    // INV-005: unclear twice -> declined
    res = await handleReply(id("INV-005"), "Hmm, maybe, let me think.");
    assert.equal(res.state, "awaiting_reply");
    res = await handleReply(id("INV-005"), "Not sure yet.");
    assert.equal(res.status, "DECLINED");
    // INV-006: silent -> reminder -> no response
    const t0 = Date.now();
    await tick(t0 + 31 * 60000);
    assert.ok(repo.messages.some((m) => m.kind === "reminder" && m.subject!.includes("[INV-006]")));
    await tick(t0 + 31 * 60000 + 31 * 60000);
    const v = await campaignView(campaign.id);
    console.log(v!.summary.join("\n"));
    assert.deepEqual(v!.summary, [
      "INV-001 | CONFIRMED | 12000",
      "INV-002 | DECLINED | -",
      "INV-003 | DECLINED | -",
      "INV-004 | ESCALATED | -",
      "INV-005 | DECLINED | -",
      "INV-006 | NO_RESPONSE | -",
    ]);
    const sum = repo.messages.filter((m) => m.kind === "summary");
    assert.equal(sum.length, 1);
    assert.ok(sum[0].subject!.startsWith("[GL Creator Outreach] Summary"));
  });

  await test("counter at max then accept -> confirmed at max; opt-out gets no email", async () => {
    const repo = new MemoryRepo();
    setRepo(repo);
    const r = await parseRosterBuffer(await book([{ name: "Creators", rows: creators }, { name: "Invitations", rows: [IH, inv("INV-001", "C001"), inv("INV-002", "C002")] }]));
    const { invitations } = await startCampaign(r.roster!, "t.xlsx");
    await handleReply(invitations[0].id, "I charge 30000.");
    const res = await handleReply(invitations[0].id, "Okay fine, I accept.");
    assert.equal(res.status, "CONFIRMED");
    const after = await repo.getInvitation(invitations[0].id);
    assert.equal(after!.agreed_fee, 14000);
    const before = repo.messages.length;
    const o = await handleReply(invitations[1].id, "Please stop emailing me.");
    assert.equal(o.status, "DECLINED");
    assert.ok(!repo.messages.slice(before).some((m) => m.direction === "out" && m.to_email === "aman@example.com"));
  });

  await test("simple yes -> confirmed at standard", async () => {
    const repo = new MemoryRepo();
    setRepo(repo);
    const r = await parseRosterBuffer(await book([{ name: "Creators", rows: creators }, { name: "Invitations", rows: [IH, inv("INV-001", "C001")] }]));
    const { invitations } = await startCampaign(r.roster!, "t.xlsx");
    const res = await handleReply(invitations[0].id, "Yes, confirmed! Excited to work with GL.");
    assert.equal(res.status, "CONFIRMED");
    assert.equal((await repo.getInvitation(invitations[0].id))!.agreed_fee, 10000);
  });

  await test("bounce webhook closes the invitation and tells the manager", async () => {
    const repo = new MemoryRepo();
    setRepo(repo);
    const r = await parseRosterBuffer(await book([{ name: "Creators", rows: creators }, { name: "Invitations", rows: [IH, inv("INV-001", "C001")] }]));
    const { invitations } = await startCampaign(r.roster!, "t.xlsx");
    const offer = repo.messages.find((m) => m.kind === "offer")!;
    const res = await handleDeliveryFailure("hard_bounce", "riya@example.com", offer.subject!, "mailbox does not exist");
    assert.equal((res as { closed?: number }).closed, 1);
    const after = await repo.getInvitation(invitations[0].id);
    assert.equal(after!.status, "NO_RESPONSE");
    assert.ok(after!.outcome_reason!.startsWith("Email bounced"));
    assert.ok(repo.messages.some((m) => m.kind === "bounce" && m.direction === "out" && m.to_email === "manager@example.com"));
    assert.ok(repo.messages.some((m) => m.kind === "summary"));
  });

  console.log(`\n${passed} tests passed`);
})();
