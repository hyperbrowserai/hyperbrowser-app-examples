import { COMMENT_MARKER } from "./report";

const API = process.env.GITHUB_API_URL || "https://api.github.com";

async function gh(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) throw new Error(`GitHub API ${init.method ?? "GET"} ${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

// Updates the previous Proof of Click comment on the PR instead of stacking a new one per push.
export async function upsertPrComment(token: string, repo: string, prNumber: number, body: string): Promise<string> {
  const comments: { id: number; body?: string }[] = await gh(token, `/repos/${repo}/issues/${prNumber}/comments?per_page=100`);
  const existing = comments.find((c) => c.body?.includes(COMMENT_MARKER));
  const comment = existing
    ? await gh(token, `/repos/${repo}/issues/comments/${existing.id}`, { method: "PATCH", body: JSON.stringify({ body }) })
    : await gh(token, `/repos/${repo}/issues/${prNumber}/comments`, { method: "POST", body: JSON.stringify({ body }) });
  return comment.html_url;
}
