import { Hyperbrowser } from "@hyperbrowser/sdk";
import { buildTask, runAgent, type AgentOptions, type Verdict } from "./agent";
import { bootPreview, type PreviewOptions } from "./preview";
import { getRecordings, type Recordings } from "./recording";

export interface ProofOptions extends PreviewOptions, AgentOptions {
  task: string;
  keepPreview: boolean;
}

export interface ProofResult {
  repo: string;
  ref: string;
  task: string;
  verdict: Verdict;
  agentStatus: string;
  agentSteps: number | null;
  sessionUrl: string;
  sandboxUrl: string;
  previewUrl: string;
  previewExpiresAt: string | null;
  previewLive: boolean;
  recordings: Recordings;
}

export async function runProofOfClick(apiKey: string, opts: ProofOptions, log: (msg: string) => void): Promise<ProofResult> {
  const client = new Hyperbrowser({ apiKey, timeout: 60_000 });
  const preview = await bootPreview(client, opts, log);
  try {
    const agent = await runAgent(client, buildTask(preview.browserUrl, opts.task), opts, log);
    log("Waiting for session recordings...");
    const recordings = await getRecordings(client, agent.sessionId);
    return {
      repo: opts.repo,
      ref: opts.ref,
      task: opts.task,
      verdict: agent.verdict,
      agentStatus: agent.agentStatus,
      agentSteps: agent.agentSteps,
      sessionUrl: agent.sessionUrl,
      sandboxUrl: preview.sandboxUrl,
      previewUrl: preview.browserUrl,
      previewExpiresAt: preview.browserUrlExpiresAt,
      previewLive: opts.keepPreview,
      recordings,
    };
  } finally {
    if (opts.keepPreview) {
      log(`Leaving sandbox ${preview.sandbox.id} running; it stops after ${opts.lifetimeMinutes} minutes.`);
    } else {
      await preview.sandbox.stop().catch((err) => log(`Failed to stop sandbox: ${err.message}`));
      log(`Sandbox ${preview.sandbox.id} stopped.`);
    }
  }
}
