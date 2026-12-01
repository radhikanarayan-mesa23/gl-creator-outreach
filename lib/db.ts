import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { randomUUID } from "crypto";
import type { Campaign, Invitation, Message } from "./types";

/**
 * Storage layer. Uses Neon (Postgres) when DATABASE_URL is set; otherwise an
 * in-memory store (used by the local test suite and mock mode).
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

/** Postgres on Neon, over HTTP (works on Vercel serverless). Tables: neon/schema.sql. */
type Row = Record<string, unknown>;
const JSON_COLS = new Set(["errors", "ai"]);
const ident = (k: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(k)) throw new Error("Bad column name: " + k);
  return k;
};

class NeonRepo implements Repo {
  private sql: NeonQueryFunction<false, false>;
  constructor(url: string) {
    this.sql = neon(url);
  }
  private async q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
    try {
      return (await this.sql.query(text, params)) as T[];
    } catch (e) {
      throw new Error("Database error: " + (e as Error).message);
    }
  }
  private val(k: string, v: unknown) {
    return JSON_COLS.has(k) && v !== undefined && v !== null ? JSON.stringify(v) : v;
  }
  private insert(table: string, row: Row) {
    const keys = Object.keys(row).filter((k) => row[k] !== undefined).map(ident);
    const cols = keys.join(", ");
    const ph = keys.map((k, i) => `$${i + 1}${JSON_COLS.has(k) ? "::jsonb" : ""}`).join(", ");
    return { text: `insert into ${table} (${cols}) values (${ph}) returning *`, params: keys.map((k) => this.val(k, row[k])) };
  }
  private set(patch: Row, start = 1) {
    const keys = Object.keys(patch).filter((k) => patch[k] !== undefined).map(ident);
    return { clause: keys.map((k, i) => `${k} = $${i + start}${JSON_COLS.has(k) ? "::jsonb" : ""}`).join(", "), params: keys.map((k) => this.val(k, patch[k])) };
  }

  async createCampaign(c: Partial<Campaign>) {
    const i = this.insert("glowleaf_campaigns", c as Row);
    return (await this.q(i.text, i.params))[0] as unknown as Campaign;
  }
  async updateCampaign(id: string, patch: Partial<Campaign>) {
    const s = this.set(patch as Row, 2);
    if (!s.clause) return;
    await this.q(`update glowleaf_campaigns set ${s.clause} where id = $1`, [id, ...s.params]);
  }
  async getCampaign(id: string) {
    return ((await this.q("select * from glowleaf_campaigns where id = $1", [id]))[0] as unknown as Campaign) ?? null;
  }
  async listCampaigns(limit = 25) {
    return (await this.q("select * from glowleaf_campaigns order by created_at desc limit $1", [limit])) as unknown as Campaign[];
  }
  async claimCampaignForSummary(id: string) {
    const rows = await this.q(
      "update glowleaf_campaigns set status = 'completed', summary_sent_at = now(), completed_at = now() where id = $1 and status = 'active' and summary_sent_at is null returning id",
      [id]
    );
    return rows.length === 1;
  }
  async listActiveCampaigns() {
    return (await this.q("select * from glowleaf_campaigns where status = 'active' or (status = 'completed' and summary_text is null)")) as unknown as Campaign[];
  }
  async insertInvitations(rows: Partial<Invitation>[]) {
    const out: Invitation[] = [];
    for (const r of rows) {
      const i = this.insert("glowleaf_invitations", r as Row);
      out.push((await this.q(i.text, i.params))[0] as unknown as Invitation);
    }
    return out;
  }
  async listInvitations(campaignId: string) {
    return (await this.q("select * from glowleaf_invitations where campaign_id = $1 order by invite_id", [campaignId])) as unknown as Invitation[];
  }
  async getInvitation(id: string) {
    return ((await this.q("select * from glowleaf_invitations where id = $1", [id]))[0] as unknown as Invitation) ?? null;
  }
  async updateInvitation(id: string, version: number, patch: Partial<Invitation>) {
    const s = this.set({ ...patch, version: version + 1 } as Row, 3);
    const rows = await this.q(`update glowleaf_invitations set ${s.clause} where id = $1 and version = $2 returning id`, [id, version, ...s.params]);
    return rows.length === 1;
  }
  async findOpenInvitations(inviteId: string | null, email: string | null) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (inviteId) { params.push(inviteId); where.push(`invite_id ilike $${params.length}`); }
    if (email) { params.push(email); where.push(`creator_email ilike $${params.length}`); }
    return (await this.q(`select * from glowleaf_invitations ${where.length ? "where " + where.join(" and ") : ""} order by created_at desc limit 20`, params)) as unknown as Invitation[];
  }
  async insertMessage(m: Partial<Message>) {
    const i = this.insert("glowleaf_messages", m as Row);
    await this.q(i.text, i.params);
  }
  async listMessages(campaignId: string) {
    return (await this.q("select * from glowleaf_messages where campaign_id = $1 order by created_at", [campaignId])) as unknown as Message[];
  }
  async markInboundSeen(emailId: string) {
    const rows = await this.q("insert into glowleaf_inbound_seen (email_id) values ($1) on conflict do nothing returning email_id", [emailId]);
    return rows.length === 1;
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
    return this.campaigns.filter((c) => c.status === "active" || (c.status === "completed" && !c.summary_text)).map((c) => ({ ...c }));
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

/** The Neon connection string: DATABASE_URL, or the names Vercel's Neon integration creates. */
export const dbUrl = () => process.env.DATABASE_URL || process.env.DATABASE_POSTGRES_URL || process.env.POSTGRES_URL || "";

// Kept on globalThis so every route bundle shares one store (matters for the
// in-memory fallback: Next gives each route its own module instance).
const g = globalThis as unknown as { __glowleafRepo?: Repo };
export function getRepo(): Repo {
  if (g.__glowleafRepo) return g.__glowleafRepo;
  const url = dbUrl();
  g.__glowleafRepo = url ? new NeonRepo(url) : new MemoryRepo();
  return g.__glowleafRepo;
}

/** For tests only. */
export function setRepo(r: Repo) {
  g.__glowleafRepo = r;
}
export { MemoryRepo };
