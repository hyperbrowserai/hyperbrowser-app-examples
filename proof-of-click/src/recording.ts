import type { Hyperbrowser } from "@hyperbrowser/sdk";

export interface Recordings {
  webRecordingUrl: string | null;
  videoUrl: string | null;
  note: string | null;
}

const PENDING = new Set(["pending", "in_progress"]);

// Recordings are processed after the session stops, so poll until both settle.
export async function getRecordings(client: Hyperbrowser, sessionId: string, timeoutSec = 180): Promise<Recordings> {
  const deadline = Date.now() + timeoutSec * 1000;
  let web = await client.sessions.getRecordingURL(sessionId);
  let video = await client.sessions.getVideoRecordingURL(sessionId);
  while ((PENDING.has(web.status) || PENDING.has(video.status)) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
    if (PENDING.has(web.status)) web = await client.sessions.getRecordingURL(sessionId);
    if (PENDING.has(video.status)) video = await client.sessions.getVideoRecordingURL(sessionId);
  }

  const problems = [
    web.status !== "completed" ? `web recording ${web.status}${web.error ? `: ${web.error}` : ""}` : null,
    video.status !== "completed" ? `video recording ${video.status}${video.error ? `: ${video.error}` : ""}` : null,
  ].filter(Boolean);

  return {
    webRecordingUrl: web.status === "completed" ? (web.recordingUrl ?? null) : null,
    videoUrl: video.status === "completed" ? (video.recordingUrl ?? null) : null,
    note: problems.length ? problems.join("; ") : null,
  };
}
