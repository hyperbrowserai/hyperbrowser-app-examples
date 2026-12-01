import type { ProofResult } from "./run";

export const COMMENT_MARKER = "<!-- proof-of-click -->";

const ICON = { pass: "✅", fail: "❌", inconclusive: "⚠️" } as const;

export function toMarkdown(r: ProofResult): string {
  const v = r.verdict;
  const lines = [
    COMMENT_MARKER,
    `### ${ICON[v.verdict]} Proof of Click: **${v.verdict.toUpperCase()}**`,
    "",
    `> ${v.reason.replace(/\n+/g, " ")}`,
    "",
    `**Checked:** ${r.task.split("\n")[0].slice(0, 200)}`,
    "",
    "| | |",
    "| - | - |",
    `| Video (MP4) | ${r.recordings.videoUrl ? `[recording.mp4](${r.recordings.videoUrl})` : "not available"} |`,
    `| Web recording (rrweb) | ${r.recordings.webRecordingUrl ? `[recording.json](${r.recordings.webRecordingUrl})` : "not available"} |`,
    `| Session in dashboard | [${r.sessionUrl}](${r.sessionUrl}) (team members only) |`,
    `| Preview | [preview link](${r.previewUrl}), expires ${r.previewExpiresAt ?? "with the sandbox"}. ${
      r.previewLive ? "Sandbox left running until its lifetime ends." : "Sandbox was stopped after the run, so the link no longer loads."
    } |`,
  ];
  if (r.recordings.note) lines.push("", `_Recording note: ${r.recordings.note}_`);
  if (v.steps.length) {
    lines.push("", "<details><summary>Steps the agent reported</summary>", "");
    v.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
    lines.push("", "</details>");
  }
  lines.push(
    "",
    `<sub>Hyperbrowser Claude Computer Use, agent status \`${r.agentStatus}\`${r.agentSteps != null ? `, ${r.agentSteps} steps` : ""}. Recording links are signed and may expire; the dashboard link does not.</sub>`,
  );
  return lines.join("\n");
}

export function toTerminal(r: ProofResult): string {
  const v = r.verdict;
  const out = [
    "",
    `${ICON[v.verdict]}  ${v.verdict.toUpperCase()}: ${v.reason}`,
    "",
    ...v.steps.map((s, i) => `   ${i + 1}. ${s}`),
    "",
    `Video:          ${r.recordings.videoUrl ?? "not available"}`,
    `Web recording:  ${r.recordings.webRecordingUrl ?? "not available"}`,
    `Session:        ${r.sessionUrl}`,
    `Preview:        ${r.previewUrl}`,
    `                expires ${r.previewExpiresAt ?? "with the sandbox"}; ${r.previewLive ? "sandbox left running" : "sandbox stopped (pass --keep-preview to keep it up)"}`,
  ];
  if (r.recordings.note) out.push(`Note:           ${r.recordings.note}`);
  return out.join("\n");
}
