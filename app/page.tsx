import Uploader from "./uploader";
import RecentCampaigns from "./recent";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>Every creator, <span>settled by lunch.</span></h1>
        <p className="lead">
          Upload the campaign roster once. Petalpost emails each creator their standard fee, negotiates inside the
          approved max, chases non-replies once, and sends anything off-brief to you. One summary arrives when every
          invitation is settled.
        </p>
      </section>
      <div className="grid2">
        <section className="glass card rise" aria-labelledby="up-h">
          <Uploader />
        </section>
        <section className="glass card rise d1" aria-labelledby="rules-h">
          <h2 id="rules-h">The rules it follows</h2>
          <ol className="steps">
            <li>Every creator is offered their <b>standard fee</b>.</li>
            <li>Asks up to the <b>approved max</b> are agreed. Above it: <b>one</b> counter at the max, then a polite no.</li>
            <li>Exclusivity or ad-reuse asks not in the brief go to you as <code>ESCALATION [INV-xxx]</code>.</li>
            <li>Unclear replies get <b>one</b> clarification, then count as a no.</li>
            <li>No reply gets <b>one</b> reminder, then <code>NO_RESPONSE</code>. Opt-outs are never emailed again.</li>
            <li>Broken roster? You see exactly what&apos;s wrong, and <b>nothing</b> goes to creators.</li>
          </ol>
        </section>
      </div>
      <RecentCampaigns />
    </>
  );
}
