export const metadata = { title: "How it works · Petalpost Creator Desk" };

const stages = ["Trigger", "Input", "Context", "Processing", "AI", "Output"];
const actors: { name: string; role: string; cells: (string | null)[] }[] = [
  {
    name: "Brand manager",
    role: "Owns the campaign, decides escalations",
    cells: ["Uploads roster .xlsx", null, null, null, null, "★ Human review gate: gets ESCALATION [INV-x] emails + one summary"],
  },
  {
    name: "Web app (Next.js on Vercel)",
    role: "Receives uploads and replies",
    cells: ["POST /api/campaigns", "Reads Creators + Invitations sheets", null, "Validates file: sheets, creator on list, emails, manager email, fees", null, "Dashboard: status, threads, summary"],
  },
  {
    name: "Rules engine (code)",
    role: "Applies Petalpost's fee and follow-up rules",
    cells: ["Cron tick every minute", null, "Loads std fee, max fee, offer, flags, brief", "Decides: confirm / counter once at max / polite no / clarify once / escalate / remind once / NO_RESPONSE", null, "Chooses the email template"],
  },
  {
    name: "Database (Supabase)",
    role: "Keeps invitations, state and every email",
    cells: [null, "Stores invitations", "Thread history, negotiation state", null, null, "Summary lines"],
  },
  {
    name: "LLM (OpenRouter)",
    role: "Reads creator replies only",
    cells: [null, null, null, null, "Extracts intent, fee asked, exclusivity / usage-rights flags as JSON", null],
  },
  {
    name: "Resend",
    role: "Sends and receives email",
    cells: ["Creator reply arrives → webhook", "Fetches reply text", null, null, null, "Sends [INV-x] emails to creators and manager"],
  },
  {
    name: "Creator",
    role: "Micro-influencer, email only",
    cells: ["Replies in own words", null, null, null, null, "Receives offer / counter / confirmation"],
  },
];

export default function HowItWorks() {
  return (
    <>
      <section className="hero">
        <h1>AI reads. <span>Code decides.</span></h1>
        <p className="lead">
          From trigger to output, each actor's steps in its own row. Checking and deciding (Processing) are kept apart
          from the AI, which only reads what a creator said, so the approved max can never be exceeded.
        </p>
      </section>
      <div className="glass flush rise">
        <div className="tablewrap">
          <table className="map" style={{ minWidth: 960 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: 180 }}>Actor</th>
                {stages.map((s, i) => (
                  <th scope="col" key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {actors.map((a) => (
                <tr key={a.name}>
                  <th scope="row" style={{ textTransform: "none", letterSpacing: 0, fontSize: 14, color: "var(--ink)" }}>
                    {a.name}
                    <div className="sub" style={{ fontWeight: 400 }}>{a.role}</div>
                  </th>
                  {a.cells.map((c, i) => (
                    <td key={i} className={c ? (c.startsWith("★") ? "gate" : "on") : undefined}>{c || ""}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <h2 className="section">API (for automated testing)</h2>
      <div className="glass card rise d1 api">
        <div><code>POST /api/campaigns</code>: upload the roster as <code>multipart/form-data</code> with field <code>file</code> (.xlsx in the template format). Also accepts a raw .xlsx body or JSON <code>{"{ creators: [...], invitations: [...] }"}</code>. Returns <code>201</code> with <code>campaign_id</code>, or <code>400</code> with <code>errors[]</code> (nothing sent to creators).</div>
        <div><code>GET /api/campaigns/:id</code>: invitations, email log and summary lines. Add <code>?format=text</code> for plain <code>INV-001 | CONFIRMED | 12000</code> lines.</div>
        <div><code>POST /api/simulate-reply</code>: <code>{"{ campaign_id, invite_id, text }"}</code> feeds a creator reply without real email.</div>
        <div><code>POST /api/inbound</code>: Resend <code>email.received</code> webhook (real replies are also polled every minute).</div>
        <div><code>GET /api/tick</code>: runs reminders, timeouts and the summary (called every minute).</div>
        <div><code>GET /api/health</code>: shows the mode (live/mock email, AI, database).</div>
      </div>
    </>
  );
}
