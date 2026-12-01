import Uploader from "./uploader";
import RecentCampaigns from "./recent";
import CreatorCommunityArc from "@/components/ui/creator-community-arc";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <CreatorCommunityArc
        headline="Every creator, settled by lunch."
        subheadline="Upload the campaign roster once. GL emails each creator their standard fee, negotiates inside the approved max, chases non-replies once, and sends anything off-brief to you."
        ctaLabel="Upload a Roster"
        ctaHref="#upload"
      />
      <div className="grid2" id="upload" style={{ marginTop: 120 }}>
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
