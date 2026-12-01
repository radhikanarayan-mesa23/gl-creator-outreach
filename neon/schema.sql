-- GL creator outreach: database schema (Postgres on Neon). Run once in the Neon SQL editor.
-- All tables are prefixed glowleaf_ and have RLS enabled with no policies,
-- so only the server (service role key) can read or write them.

create table if not exists glowleaf_campaigns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_name text,
  status text not null default 'active',          -- active | completed | rejected
  errors jsonb not null default '[]'::jsonb,
  summary_text text,
  summary_sent_at timestamptz,
  completed_at timestamptz
);

create table if not exists glowleaf_invitations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references glowleaf_campaigns(id) on delete cascade,
  created_at timestamptz not null default now(),
  invite_id text not null,
  creator_id text not null,
  creator_name text,
  creator_email text not null,
  niche text,
  standard_fee integer not null,
  max_fee integer not null,
  campaign_name text,
  deliverables text,
  post_deadline text,
  manager_email text not null,
  -- negotiation state
  state text not null default 'awaiting_reply',   -- awaiting_reply | final
  status text,                                     -- CONFIRMED | DECLINED | NO_RESPONSE | ESCALATED (final only)
  current_offer integer not null,
  agreed_fee integer,
  countered_with_max boolean not null default false,
  clarification_asked boolean not null default false,
  reminder_sent boolean not null default false,
  opted_out boolean not null default false,
  awaiting_since timestamptz not null default now(),
  outcome_reason text,
  version integer not null default 0
);
create index if not exists glowleaf_inv_campaign_idx on glowleaf_invitations(campaign_id);
create index if not exists glowleaf_inv_lookup_idx on glowleaf_invitations(invite_id, creator_email);

create table if not exists glowleaf_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  campaign_id uuid references glowleaf_campaigns(id) on delete cascade,
  invitation_id uuid references glowleaf_invitations(id) on delete cascade,
  direction text not null,                         -- out | in
  kind text not null,                              -- offer | reminder | clarify | counter | confirm | decline | holding | escalation | summary | file_error | reply
  to_email text,
  from_email text,
  subject text,
  body text,
  provider_id text,
  delivery text,                                   -- sent | mock | failed:<reason>
  ai jsonb
);
create index if not exists glowleaf_msg_inv_idx on glowleaf_messages(invitation_id);
create index if not exists glowleaf_msg_campaign_idx on glowleaf_messages(campaign_id);

create table if not exists glowleaf_inbound_seen (
  email_id text primary key,
  created_at timestamptz not null default now()
);

alter table glowleaf_campaigns enable row level security;
alter table glowleaf_invitations enable row level security;
alter table glowleaf_messages enable row level security;
alter table glowleaf_inbound_seen enable row level security;
