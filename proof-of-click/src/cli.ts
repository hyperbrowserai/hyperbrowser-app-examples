#!/usr/bin/env node
import type { ClaudeComputerUseLlm } from "@hyperbrowser/sdk/types";
import { parseArgs } from "node:util";
import { DEFAULTS } from "./defaults";
import { toMarkdown, toTerminal } from "./report";
import { runProofOfClick } from "./run";

const HELP = `proof-of-click: boot a branch in a Hyperbrowser sandbox and have a computer-use agent verify a UI change.

Usage:
  proof-of-click --repo <git url> --ref <branch|sha|refs/pull/N/head> --task "<what should work>" [options]

Options:
  --dir <path>            App folder inside the repo (default: repo root)
  --install <cmd>         Install command (default: "${DEFAULTS.install}")
  --start <cmd>           Dev server command; PORT and HOST=0.0.0.0 are set (default: "${DEFAULTS.start}")
  --port <n>              Port the dev server listens on (default: ${DEFAULTS.port})
  --path <path>           Page to open first (default: "${DEFAULTS.path}")
  --boot-timeout <sec>    How long to wait for the port to answer (default: ${DEFAULTS.bootTimeoutSec})
  --lifetime <min>        Sandbox lifetime in minutes (default: ${DEFAULTS.lifetimeMinutes})
  --llm <model>           Claude Computer Use model (default: ${DEFAULTS.llm})
  --max-steps <n>         Agent step budget (default: ${DEFAULTS.maxSteps})
  --keep-preview          Leave the sandbox running after the verdict, until its lifetime ends
  --markdown              Also print the PR comment markdown
  -h, --help

Env: HYPERBROWSER_API_KEY (required), ANTHROPIC_API_KEY (optional, bring your own model key),
     GIT_CLONE_TOKEN (optional, for private repos; it is passed into the sandbox).
Exit code: 0 pass, 1 fail or inconclusive, 2 error.`;

async function main() {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file; rely on the real environment.
  }
  const { values } = parseArgs({
    options: {
      repo: { type: "string" },
      ref: { type: "string" },
      task: { type: "string" },
      dir: { type: "string" },
      install: { type: "string" },
      start: { type: "string" },
      port: { type: "string" },
      path: { type: "string" },
      "boot-timeout": { type: "string" },
      lifetime: { type: "string" },
      llm: { type: "string" },
      "max-steps": { type: "string" },
      "keep-preview": { type: "boolean", default: false },
      markdown: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (!values.repo || !values.ref || !values.task) {
    console.error("Missing --repo, --ref or --task.\n\n" + HELP);
    return 2;
  }
  const apiKey = process.env.HYPERBROWSER_API_KEY;
  if (!apiKey) {
    console.error("HYPERBROWSER_API_KEY is not set.");
    return 2;
  }

  const result = await runProofOfClick(
    apiKey,
    {
      repo: values.repo,
      ref: values.ref,
      task: values.task,
      dir: values.dir ?? DEFAULTS.dir,
      install: values.install ?? DEFAULTS.install,
      start: values.start ?? DEFAULTS.start,
      port: Number(values.port ?? DEFAULTS.port),
      path: values.path ?? DEFAULTS.path,
      bootTimeoutSec: Number(values["boot-timeout"] ?? DEFAULTS.bootTimeoutSec),
      lifetimeMinutes: Number(values.lifetime ?? DEFAULTS.lifetimeMinutes),
      llm: (values.llm ?? DEFAULTS.llm) as ClaudeComputerUseLlm,
      maxSteps: Number(values["max-steps"] ?? DEFAULTS.maxSteps),
      anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
      cloneToken: process.env.GIT_CLONE_TOKEN || undefined,
      keepPreview: values["keep-preview"],
    },
    (msg) => console.error(`• ${msg}`),
  );

  console.log(toTerminal(result));
  if (values.markdown) console.log("\n" + toMarkdown(result));
  return result.verdict.verdict === "pass" ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`Error: ${err instanceof Error ? err.message : err}`);
    process.exit(2);
  },
);
