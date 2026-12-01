import type { ClaudeComputerUseLlm } from "@hyperbrowser/sdk/types";
import { appendFileSync, readFileSync } from "node:fs";
import { DEFAULTS } from "./defaults";
import { upsertPrComment } from "./github";
import { toMarkdown } from "./report";
import { runProofOfClick } from "./run";

// action.yml maps each `with:` input to a POC_* environment variable.
function input(name: string, fallback = ""): string {
  const value = process.env[`POC_${name.toUpperCase().replace(/-/g, "_")}`];
  return value && value.trim() !== "" ? value.trim() : fallback;
}

function setOutput(name: string, value: string) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}<<__POC__\n${value}\n__POC__\n`);
}

export function taskFromPr(title: string, body: string | null): string {
  const cleanBody = (body ?? "").replace(/<!--[\s\S]*?-->/g, "").trim().slice(0, 1500);
  return cleanBody ? `${title}\n\n${cleanBody}` : title;
}

async function main() {
  const apiKey = input("hyperbrowser-api-key");
  if (!apiKey) {
    // Pull requests from forks don't receive repository secrets.
    console.log("::warning::HYPERBROWSER_API_KEY is not available to this run (fork PR?). Skipping Proof of Click.");
    return 0;
  }

  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
  const pr = event.pull_request;
  if (!pr) throw new Error("Proof of Click must run on a pull_request event.");

  const task = input("task") || taskFromPr(pr.title, pr.body);
  const result = await runProofOfClick(
    apiKey,
    {
      repo: pr.head.repo?.clone_url ?? pr.base.repo.clone_url,
      ref: pr.head.sha,
      task,
      dir: input("working-directory", DEFAULTS.dir),
      install: input("install-command", DEFAULTS.install),
      start: input("start-command", DEFAULTS.start),
      port: Number(input("port", String(DEFAULTS.port))),
      path: input("path", DEFAULTS.path),
      bootTimeoutSec: Number(input("boot-timeout", String(DEFAULTS.bootTimeoutSec))),
      lifetimeMinutes: Number(input("lifetime-minutes", String(DEFAULTS.lifetimeMinutes))),
      llm: input("llm", DEFAULTS.llm) as ClaudeComputerUseLlm,
      maxSteps: Number(input("max-steps", String(DEFAULTS.maxSteps))),
      anthropicApiKey: input("anthropic-api-key") || undefined,
      cloneToken: input("clone-token") || undefined,
      keepPreview: input("keep-preview", "false") === "true",
    },
    (msg) => console.log(msg),
  );

  const markdown = toMarkdown(result);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown + "\n");
  setOutput("verdict", result.verdict.verdict);
  setOutput("reason", result.verdict.reason);
  setOutput("video-url", result.recordings.videoUrl ?? "");
  setOutput("recording-url", result.recordings.webRecordingUrl ?? "");
  setOutput("session-url", result.sessionUrl);

  const token = input("github-token");
  if (token) {
    const url = await upsertPrComment(token, process.env.GITHUB_REPOSITORY!, pr.number, markdown);
    console.log(`Posted PR comment: ${url}`);
  }

  console.log(`Verdict: ${result.verdict.verdict}: ${result.verdict.reason}`);
  const failOn = input("fail-on", "fail");
  const failing = failOn === "never" ? [] : failOn === "inconclusive" ? ["fail", "inconclusive"] : ["fail"];
  if (failing.includes(result.verdict.verdict)) {
    console.log(`::error::Proof of Click verdict: ${result.verdict.verdict}`);
    return 1;
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.log(`::error::${err instanceof Error ? err.message : err}`);
    process.exit(1);
  },
);
