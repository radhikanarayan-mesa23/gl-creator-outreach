import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import type { Campaign, Invitation, Message } from "./types";

/**
 * Storage layer. Uses Supabase (Postgres) when SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY are set; otherwise an in-memory store
 * (used by the local test suite).
 */
export interface Repo {
  createCampaign(c: Partial<Campaign>): Promise<Campaign>;
  updateCampaign(id: string, patch: Partial<Campaign>): Promise<void>;
  getCampaign(id: string): Promise<Campaign | null>;
  listCampaigns(limit?: number): Promise<Campaign[]>;
  listActiveCampaigns(): Promise<Campaign[]>;
  /** Atomically mark an active campaign completed; true only for the caller that wins. */
  claimCampaignForSummary(id: string): Promise<boolean>;
  insertInvitations(rows: Partial<Invitation>[]): Promise<Invitation[]>;
  listInvitations(campaignId: string): Promise<Invitation[]>;
  getInvitation(id: string): Promise<Invitation | null>;
  /** Optimistic update: only applies if version matches. Returns true on success. */
  updateInvitation(id: string, version: number, patch: Partial<Invitation>): Promise<boolean>;
  findOpenInvitations(inviteId: string | null, email: string | null): Promise<Invitation[]>;
  insertMessage(m: Partial<Message>): Promise<void>;
  listMessages(campaignId: string): Promise<Message[]>;
  /** Returns true if this inbound email id was not seen before. */
  markInboundSeen(emailId: string): Promise<boolean>;
}

class SupabaseRepo implements Repo {
  constructor(private sb: SupabaseClient) {}

  private check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error("Database error: " + res.error.message);
    return res.data;
  }

  async createCampaign(c: Partial<Campaign>) {
    return this.check(await this.sb.from("glowleaf_campaigns").insert(c).select().single()) as Campaign;
  }
  async updateCampaign(id: string, patch: Partial<Campaign>) {
    this.check(await this.sb.from("glowleaf_campaigns").update(patch).eq("id", id));
  }
  async getCampaign(id: string) {
    return this.check(await this.sb.from("glowleaf_campaigns").select().eq("id", id).maybeSingle()) as Campaign | null;
  }
  async listCampaigns(limit = 25) {
    return this.check(
      await this.sb.from("glowleaf_campaigns").select().order("created_at", { ascending: false }).limit(limit)
    ) as Campaign[];
  }
  async claimCampaignForSummary(id: string) {
    const now = new Date().toISOString();
    const data = this.check(
      await this.sb
        .from("glowleaf_campaigns")
        .update({ status: "completed", summary_sent_at: now, completed_at: now })
        .eq("id", id)
        .eq("status", "active")
        .is("summary_sent_at", null)
        .select("id")
    ) as { id: string }[];
    return data.length === 1;
  }
  async listActiveCampaigns() {
    return this.check(await this.sb.from("glowleaf_campaigns").select().eq("status", "active")) as Campaign[];
  }
  async insertInvitations(rows: Partial<Invitation>[]) {
    return this.check(await this.sb.from("glowleaf_invitations").insert(rows).select()) as Invitation[];
  }
  async listInvitations(campaignId: string) {
    return this.check(
      await this.sb.from("glowleaf_invitations").select().eq("campaign_id", campaignId).order("invite_id")
    ) as Invitation[];
  }
  async getInvitation(id: string) {
    return this.check(await this.sb.from("glowleaf_invitations").select().eq("id", id).maybeSingle()) as Invitation | null;
  }
  async updateInvitation(id: string, version: number, patch: Partial<Invitation>) {
    const data = this.check(
      await this.sb
        .from("glowleaf_invitations")
        .update({ ...patch, version: version + 1 })
        .eq("id", id)
        .eq("version", version)
        .select("id")
    ) as { id: string }[];
    return data.length === 1;
  }
  async findOpenInvitations(inviteId: string | null, email: string | null) {
    let q = this.sb.from("glowleaf_invitations").select().order("created_at", { ascending: false }).limit(20);
    if (inviteId) q = q.ilike("invite_id", inviteId);
    if (email) q = q.ilike("creator_email", email);
    return this.check(await q) as Invitation[];
  }
  async insertMessage(m: Partial<Message>) {
    this.check(await this.sb.from("glowleaf_messages").insert(m));
  }
  async listMessages(campaignId: string) {
    return this.check(
      await this.sb.from("glowleaf_messages").select().eq("campaign_id", campaignId).order("created_at")
    ) as Message[];
  }
  async markInboundSeen(emailId: string) {
    const res = await this.sb.from("glowleaf_inbound_seen").insert({ email_id: emailId });
    if (res.error) {
      if (res.error.code === "23505") return false; // duplicate
      throw new Error("Database error: " + res.error.message);
    }
    return true;
  }
}

class MemoryRepo implements Repo {
  campaigns: Campaign[] = [];
  invitations: Invitation[] = [];
  messages: Message[] = [];
  seen = new Set<string>();
  private now = () => new Date().toISOString();

  async createCampaign(c: Partial<Campaign>) {
    const row: Campaign = {
      id: randomUUID(),
      created_at: this.now(),
      file_name: null,
      status: "active",
      errors: [],
      summary_text: null,
      summary_sent_at: null,
      completed_at: null,
      ...c,
    } as Campaign;
    this.campaigns.push(row);
    return { ...row };
  }
  async updateCampaign(id: string, patch: Partial<Campaign>) {
    const c = this.campaigns.find((x) => x.id === id);
    if (c) Object.assign(c, patch);
  }
  async getCampaign(id: string) {
    const c = this.campaigns.find((x) => x.id === id);
    return c ? { ...c } : null;
  }
  async listCampaigns(limit = 25) {
    return [...this.campaigns].reverse().slice(0, limit);
  }
  async claimCampaignForSummary(id: string) {
    const c = this.campaigns.find((x) => x.id === id);
    if (!c || c.status !== "active" || c.summary_sent_at) return false;
    const now = new Date().toISOString();
    Object.assign(c, { status: "completed", summary_sent_at: now, completed_at: now });
    return true;
  }
  async listActiveCampaigns() {
    return this.campaigns.filter((c) => c.status === "active").map((c) => ({ ...c }));
  }
  async insertInvitations(rows: Partial<Invitation>[]) {
    const out = rows.map(
      (r) =>
        ({
          id: randomUUID(),
          created_at: this.now(),
          state: "awaiting_reply",
          status: null,
          agreed_fee: null,
          countered_with_max: false,
          clarification_asked: false,
          reminder_sent: false,
          opted_out: false,
          awaiting_since: this.now(),
          outcome_reason: null,
          version: 0,
          ...r,
        }) as Invitation
    );
    this.invitations.push(...out);
    return out.map((x) => ({ ...x }));
  }
  async listInvitations(campaignId: string) {
    return this.invitations
      .filter((i) => i.campaign_id === campaignId)
      .sort((a, b) => a.invite_id.localeCompare(b.invite_id))
      .map((x) => ({ ...x }));
  }
  async getInvitation(id: string) {
    const i = this.invitations.find((x) => x.id === id);
    return i ? { ...i } : null;
  }
  async updateInvitation(id: string, version: number, patch: Partial<Invitation>) {
    const i = this.invitations.find((x) => x.id === id);
    if (!i || i.version !== version) return false;
    Object.assign(i, patch, { version: version + 1 });
    return true;
  }
  async findOpenInvitations(inviteId: string | null, email: string | null) {
    return this.invitations
      .filter(
        (i) =>
          (!inviteId || i.invite_id.toLowerCase() === inviteId.toLowerCase()) &&
          (!email || i.creator_email.toLowerCase() === email.toLowerCase())
      )
      .reverse()
      .map((x) => ({ ...x }));
  }
  async insertMessage(m: Partial<Message>) {
    this.messages.push({ id: randomUUID(), created_at: this.now(), ...m } as Message);
  }
  async listMessages(campaignId: string) {
    return this.messages.filter((m) => m.campaign_id === campaignId);
  }
  async markInboundSeen(emailId: string) {
    if (this.seen.has(emailId)) return false;
    this.seen.add(emailId);
    return true;
  }
}

// Kept on globalThis so every route bundle shares one store (matters for the
// in-memory fallback: Next gives each route its own module instance).
const g = globalThis as unknown as { __glowleafRepo?: Repo };
export function getRepo(): Repo {
  if (g.__glowleafRepo) return g.__glowleafRepo;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  g.__glowleafRepo =
    url && key
      ? new SupabaseRepo(createClient(url, key, { auth: { persistSession: false } }))
      : new MemoryRepo();
  return g.__glowleafRepo;
}

/** For tests only. */
export function setRepo(r: Repo) {
  g.__glowleafRepo = r;
}
export { MemoryRepo };
