# Testing

Mapped to the seven test types in Atlassian's guide, plus bad-data and manual checks.

| Type | What it proves here | Where |
|---|---|---|
| Unit | Fee parsing, email validation, timers | `tests/extra.ts` `[unit]` |
| Integration | Roster to engine to database to one offer email each | `[integration]`, `tests/run.ts` |
| Functional | The rules: accept up to max, one counter, escalate exclusivity/usage rights, one clarification, one reminder | `[functional]`, `tests/run.ts` |
| End-to-end / Acceptance | Six creators, every outcome, exactly one summary with the brief's lines | `[e2e+acceptance]` |
| Performance | 200 creators parsed and offered in well under 10 s | `[performance]` |
| Smoke | Live site up, Gmail, Neon, AI configured, bad upload rejected | `npm run smoke` |
| Security / bad data | Prompt injection cannot lift the fee past max; closed deals cannot be reopened; bad rosters rejected | `[security]`, `[bad-data]` |

Run everything: `npm test` (26 automated checks, no network) and `npm run smoke` (live, sends no email).

## Exploratory checklist (manual, about 15 minutes)
1. Upload `GL_Mock_Roster_2.xlsx`: three offers arrive, subject starts `[INV-00x]`.
2. Reply "Yes" from one inbox: reply arrives in the same thread; confirmation follows.
3. Reply asking for more than max: one counter at max. Reply again asking for more: polite decline.
4. Reply asking for exclusivity: creator gets a holding reply; manager gets `ESCALATION [INV-00x]`.
5. Upload a broken file: manager is told what is wrong; no creator gets an email.
6. Upload a roster with a mistyped address: bounce alert reaches the manager.
7. Leave one creator silent: one reminder, then NO_RESPONSE.
8. When all are settled, the manager gets one email titled `Creator outreach summary`.
