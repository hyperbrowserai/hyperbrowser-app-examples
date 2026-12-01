import { HyperbrowserError, type Hyperbrowser } from "@hyperbrowser/sdk";

type SandboxHandle = Awaited<ReturnType<Hyperbrowser["sandboxes"]["create"]>>;

export interface PreviewOptions {
  repo: string;
  ref: string;
  dir: string;
  install: string;
  start: string;
  port: number;
  path: string;
  bootTimeoutSec: number;
  lifetimeMinutes: number;
  cloneToken?: string;
}

export interface Preview {
  sandbox: SandboxHandle;
  sandboxUrl: string;
  url: string;
  browserUrl: string;
  browserUrlExpiresAt: string | null;
}

const APP_DIR = "/home/ubuntu/app";
const LOG_FILE = "/tmp/proof-of-click-app.log";

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

// Setup commands are idempotent, so a request that fails with a retryable
// network error is run once more.
async function run(sandbox: SandboxHandle, command: string, opts: { cwd?: string; env?: Record<string, string>; timeoutMs?: number } = {}) {
  const exec = () => sandbox.exec(command, { timeoutMs: 10 * 60_000, ...opts });
  const result = await exec().catch((err) => {
    if (err instanceof HyperbrowserError && err.retryable) return exec();
    throw err;
  });
  if (result.exitCode !== 0) {
    const output = `${result.stdout}\n${result.stderr}`.trim().slice(-2000);
    throw new Error(`Command failed (exit ${result.exitCode}): ${command}\n${output}`);
  }
  return result;
}

export async function bootPreview(client: Hyperbrowser, opts: PreviewOptions, log: (msg: string) => void): Promise<Preview> {
  log("Creating Hyperbrowser sandbox (node image)...");
  const sandbox = await client.sandboxes.create({ imageName: "node", timeoutMinutes: opts.lifetimeMinutes });
  log(`Sandbox ${sandbox.id} is up.`);

  try {
    log(`Fetching ${opts.repo} @ ${opts.ref}...`);
    const auth = opts.cloneToken
      ? `-c http.extraHeader="Authorization: Basic $(printf 'x-access-token:%s' "$CLONE_TOKEN" | base64 -w0)" `
      : "";
    await run(
      sandbox,
      [
        `rm -rf ${APP_DIR}`,
        `git init -q ${APP_DIR}`,
        `cd ${APP_DIR}`,
        `git remote add origin ${shellQuote(opts.repo)}`,
        `git ${auth}fetch -q --depth 1 origin ${shellQuote(opts.ref)}`,
        `git checkout -q FETCH_HEAD`,
        `git log -1 --format='%h %s'`,
      ].join(" && "),
      { env: opts.cloneToken ? { CLONE_TOKEN: opts.cloneToken } : undefined },
    );

    const cwd = opts.dir ? `${APP_DIR}/${opts.dir.replace(/^\/+/, "")}` : APP_DIR;
    log(`Installing: ${opts.install}`);
    await run(sandbox, opts.install, { cwd });

    log(`Starting: ${opts.start} (port ${opts.port})`);
    const env = { PORT: String(opts.port), HOST: "0.0.0.0", BROWSER: "none", CI: "true" };
    await sandbox.processes.start(`${opts.start} > ${LOG_FILE} 2>&1`, { cwd, env });
    await waitForPort(sandbox, opts.port, opts.bootTimeoutSec);

    const exposure = await sandbox.expose({ port: opts.port, auth: true });
    if (!exposure.browserUrl) {
      throw new Error("Authenticated port was exposed without a browserUrl");
    }
    const browserUrl = new URL(exposure.browserUrl);
    browserUrl.searchParams.set("next", opts.path);
    log(`Preview exposed on port ${opts.port} (auth required, browser link expires ${exposure.browserUrlExpiresAt ?? "n/a"}).`);

    return {
      sandbox,
      sandboxUrl: sandbox.sessionUrl,
      url: exposure.url,
      browserUrl: browserUrl.toString(),
      browserUrlExpiresAt: exposure.browserUrlExpiresAt ?? null,
    };
  } catch (err) {
    await sandbox.stop().catch(() => {});
    throw err;
  }
}

async function waitForPort(sandbox: SandboxHandle, port: number, timeoutSec: number) {
  const probe = `node -e "fetch('http://127.0.0.1:${port}/').then(() => process.exit(0), () => process.exit(1))"`;
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    const result = await sandbox.exec(probe, { timeoutMs: 15_000 }).catch(() => null);
    if (result?.exitCode === 0) return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  const tail = await sandbox.exec(`tail -n 40 ${LOG_FILE}`).catch(() => null);
  throw new Error(`App did not answer on port ${port} within ${timeoutSec}s.\n${tail?.stdout ?? ""}`);
}
