# GL Creator Outreach

Mesa T2 mid-term build (AI with Mihirr Sose), Section B: **Locking Creator Collaborations at GL**.

The brand manager uploads a campaign roster (.xlsx). The app emails every creator their standard fee, reads replies with an LLM, negotiates within the approved maximum using fixed rules, chases non-replies once, escalates off-brief requests, and sends the manager **one** summary when every invitation is settled.

## What it does

| Situation | What happens | Final status |
|---|---|---|
| Creator says yes | Confirmation email at the agreed fee | `CONFIRMED` |
| Asks above standard, up to max | Agreed at that fee | `CONFIRMED` |
| Asks above max | One counter at the max (final offer) | waits |
| Still wants more than max | Polite no | `DECLINED` |
| Asks for exclusivity / ad reuse not in the brief | Holding reply to creator + `ESCALATION [INV-xxx]` email to manager (neither agreed nor refused) | `ESCALATED` |
| Unclear reply | One clarification request; still unclear means no | `DECLINED` |
| No reply | One reminder, then stop | `NO_RESPONSE` |
| "Stop emailing me" | Never emailed again | `DECLINED` |
| Broken roster (missing sheet, unknown creator, creator without email, invitation without manager email, bad fees, duplicates, not an xlsx) | Manager is told exactly what's wrong; **nothing** goes to creators | upload rejected |

Every email about an invitation starts its subject with `[INV-xxx]`. Escalations use the subject `ESCALATION [INV-xxx]`. When all invitations are final, the manager gets one email with the subject **`Creator outreach summary`**:

```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

## Design: AI reads, code decides

- **AI (OpenRouter)** only extracts facts from a reply as JSON: `intent` (accept / counter / decline / opt_out / unclear), `fee`, `asks_exclusivity`, `asks_usage_rights`. The creator's email is treated as data, never as instructions.
- **Rules engine (`lib/engine.ts`)** decides the outcome in plain code, so follower counts, rival offers or prompt injection can never push the fee past the approved max.
- If the AI is unavailable, a rule-based fallback classifier keeps the system running.

## Input format

Excel workbook with two sheets (see `public/GL_Input_Template.xlsx`):

- **Creators**: `creator_id, name, email, niche, standard_fee, max_fee`
- **Invitations**: `invite_id, creator_id, campaign, deliverables, post_deadline, manager_email`

## API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/campaigns` | Upload roster: `multipart/form-data` field `file` (.xlsx). Also accepts raw .xlsx body or JSON `{creators, invitations}`. `201` + `campaign_id`, or `400` + `errors[]` |
| GET | `/api/campaigns/:id` | Invitations, email log, summary lines (`?format=text` for plain lines) |
| POST | `/api/simulate-reply` | `{campaign_id, invite_id, text}`: feed a creator reply without real email |
| POST | `/api/inbound` | Resend `email.received` webhook |
| GET/POST | `/api/tick` | Reminders, timeouts, summary (call it every minute from an external pinger) |
| GET | `/api/health` | Mode check |

## Stack

Next.js 15 (App Router) on Vercel · Neon Postgres · Resend (send + receive) · Gemini or OpenRouter LLM · exceljs.

Replies are routed by plus-addressed reply-to (`reply+<invitation-uuid>@inbound-domain`), with a fallback match on `[INV-xxx]` in the subject plus the sender address.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in keys; leave RESEND_API_KEY empty for mock email mode
npm run dev
npm test                     # in-memory test suite (valid + invalid rosters, full negotiation)
```

Timers are configurable: `REMINDER_AFTER_MIN` (default 30), `FINAL_WAIT_MIN` (30), `CAMPAIGN_DEADLINE_MIN` (115). With the defaults, everything is settled within two hours of upload.

Database schema: `neon/schema.sql` (run it once in the Neon SQL editor, set `DATABASE_URL`).
