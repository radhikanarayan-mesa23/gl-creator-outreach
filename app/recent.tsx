import { getRepo } from "@/lib/db";

export default async function RecentCampaigns() {
  let campaigns: Awaited<ReturnType<ReturnType<typeof getRepo>["listCampaigns"]>> = [];
  try {
    campaigns = await getRepo().listCampaigns(8);
  } catch {
    return null;
  }
  if (!campaigns.length) return null;
  return (
    <section aria-labelledby="recent-h">
      <h2 className="section" id="recent-h">Recent uploads</h2>
      <div className="glass flush rise d2">
        <div className="tablewrap">
          <table>
            <thead><tr><th scope="col">Uploaded</th><th scope="col">File</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td className="num">{new Date(c.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>{c.file_name || "-"}</td>
                  <td>
                    <span className={`pill ${c.status}`}>{c.status}</span>
                    {c.status === "rejected" && <span className="sub"> · {c.errors?.length || 0} problem(s)</span>}
                  </td>
                  <td style={{ textAlign: "right" }}><a href={`/campaigns/${c.id}`}>Open →</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
