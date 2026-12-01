# Proof of Click

**Recorded proof that a pull request's UI change actually works.**

Proof of Click boots a PR's branch inside a [Hyperbrowser sandbox](https://hyperbrowser.ai/docs/sandboxes/introduction), points a hosted [Claude Computer Use](https://hyperbrowser.ai/docs/agents/claude-computer-use) agent at the running app, asks it to verify the change described in the PR, and posts the verdict on the PR with a video of the agent's session.

It works for any PR: written by a person or by any coding agent. It ships as a CLI and as a reusable GitHub Action.

![Last frame of the recorded session against the demo app](docs/recording-frame.png)

_Last frame of the MP4 recording from a real run against the [demo app](demo-app) in this folder._

## What a run looks like

```text
$ npx tsx src/cli.ts \
    --repo https://github.com/hyperbrowserai/hyperbrowser-app-examples \
    --ref cursor/proof-of-click-b099 --dir proof-of-click/demo-app --port 5173 \
    --task "Clicking the 'Add to cart' button increments the cart count and shows a confirmation message."

• Creating Hyperbrowser sandbox (node image)...
• Sandbox f1e82362-... is up.
• Fetching https://github.com/hyperbrowserai/hyperbrowser-app-examples @ cursor/proof-of-click-b099...
• Installing: npm install
• Starting: npm run dev (port 5173)
• Preview exposed on port 5173 (auth required, browser link expires 2026-12-02T19:26:07.000Z).
• Browser session 9f447e3f-... created with web + video recording.
• Claude Computer Use task ec7b33e5-... started (claude-sonnet-5-5).
• Agent finished with status "completed".
• Waiting for session recordings...
• Sandbox f1e82362-... stopped.

✅  PASS: Clicking 'Add to cart' raised the cart count from 0 to 1 and then to 2 on a second click.
    Each click also showed a confirmation message ('Added! You now have 1 item in your cart.' and then '...2 items...').

   1. Opened the preview URL; Tiny Shop loaded showing 'Cart: 0 items' and an 'Add to cart' button
   2. Clicked 'Add to cart'; the count changed to 1 and the message 'Added! You now have 1 item in your cart.' appeared
   3. Clicked 'Add to cart' again; the count changed to 2 and the message 'Added! You now have 2 items in your cart.' appeared

Video:          https://hyperbrowser-data-private-global.t3.tigrisfiles.io/recordings/9f447e3f-.../recording.mp4?X-Amz-...
Web recording:  https://hyperbrowser-data-private-global.t3.tigrisfiles.io/recordings/9f447e3f-.../recording.json?X-Amz-...
Session:        https://app.hyperbrowser.ai/sessions/9f447e3f-...
Preview:        https://5173-f1e82362-....hxproxy.io/_hb/auth?grant=...&next=%2F
                expires 2026-12-02T19:26:07.000Z; sandbox stopped (pass --keep-preview to keep it up)
```

The whole run took about 35 seconds. When the claim is false (for example `--task "Adds a 'Remove from cart' button that decreases the count"`), the agent returns `FAIL: The page has no 'Remove from cart' button...` and the CLI exits with code 1.

## Setup

```bash
cd proof-of-click
npm install
cp .env.example .env   # add HYPERBROWSER_API_KEY
```

| Variable | Required | Purpose |
| - | - | - |
| `HYPERBROWSER_API_KEY` | yes | Sandbox, browser session, agent and recordings. Get one at [hyperbrowser.ai](https://hyperbrowser.ai). |
| `ANTHROPIC_API_KEY` | no | Use your own Anthropic key for the agent's model calls (`useCustomApiKeys`). Without it, model calls use Hyperbrowser credits. |
| `GIT_CLONE_TOKEN` | no | Fetch a private repo. The token is passed into the sandbox as an environment variable for the `git fetch`. |
| `GITHUB_TOKEN` | Action only | Posts the PR comment. The Action uses the workflow's `github.token` by default. |

## CLI

```bash
npx tsx src/cli.ts --repo <git url> --ref <branch|sha|refs/pull/N/head> --task "<what should work>" [options]
# or: npm run build && node dist/cli.js ...   (the package exposes a `proof-of-click` bin)
```

| Option | Default | |
| - | - | - |
| `--dir` | repo root | App folder inside the repo |
| `--install` | `npm install` | Install command |
| `--start` | `npm run dev` | Dev server command. `PORT` and `HOST=0.0.0.0` are set for it. |
| `--port` | `3000` | Port the dev server listens on |
| `--path` | `/` | Page the agent opens first |
| `--boot-timeout` | `300` | Seconds to wait for the port to answer |
| `--lifetime` | `30` | Sandbox lifetime in minutes |
| `--llm` | `claude-sonnet-5-5` | Any [Claude Computer Use model](https://hyperbrowser.ai/docs/agents/claude-computer-use#parameters) |
| `--max-steps` | `25` | Agent step budget |
| `--keep-preview` | off | Leave the sandbox running after the verdict, until its lifetime ends |
| `--markdown` | off | Also print the PR comment markdown |

Exit code: `0` pass, `1` fail or inconclusive, `2` error.

## GitHub Action

Add `HYPERBROWSER_API_KEY` as a repository secret, then add a workflow like this:

```yaml
# .github/workflows/proof-of-click.yml
name: Proof of Click
on:
  pull_request:
    types: [opened, synchronize, reopened, edited]

permissions:
  contents: read
  pull-requests: write

jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: hyperbrowserai/hyperbrowser-app-examples/proof-of-click@main
        with:
          hyperbrowser-api-key: ${{ secrets.HYPERBROWSER_API_KEY }}
          # Everything below is optional.
          port: "3000"
          start-command: npm run dev
          # working-directory: apps/web
          # task: "The settings page has a working dark mode toggle"
          # anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          # fail-on: fail   # or: inconclusive, never
```

The Action takes the same options as the CLI (`working-directory`, `install-command`, `start-command`, `port`, `path`, `boot-timeout`, `lifetime-minutes`, `llm`, `max-steps`, `keep-preview`, `clone-token`), plus `task`, `github-token` and `fail-on`. It checks out nothing on the runner: the PR's head commit is fetched inside the sandbox. Without a `task` input, the task is the PR title plus the first 1,500 characters of the body, with HTML comments (PR template boilerplate) stripped.

On each run it:

- creates or updates a single PR comment (found by a hidden `<!-- proof-of-click -->` marker) with the verdict, the reason, MP4 and rrweb recording links, the Hyperbrowser dashboard link, the preview link, and the steps the agent reported;
- writes the same markdown to the job summary;
- sets the outputs `verdict`, `reason`, `video-url`, `recording-url` and `session-url`;
- fails the job when the verdict is `fail` (configurable with `fail-on`).

## How it works

1. **Boot the branch.** `sandboxes.create({ imageName: "node" })`, then `sandbox.exec` runs `git fetch --depth 1 origin <ref>` and `git checkout FETCH_HEAD` (branches, SHAs and `refs/pull/N/head` all work), the install command, and starts the dev server in the background with `sandbox.processes.start`. It polls the port from inside the sandbox until it answers. ([processes](https://hyperbrowser.ai/docs/sandboxes/processes))
2. **Expose an authenticated port.** `sandbox.expose({ port, auth: true })` returns a `url` that rejects requests without the sandbox token, and a `browserUrl` that sets an auth cookie and redirects to `next`. ([runtime URLs](https://hyperbrowser.ai/docs/sandboxes/runtime))
3. **Start a recorded agent.** `sessions.create({ enableWebRecording: true, enableVideoWebRecording: true })`, then `agents.claudeComputerUse.start({ task, sessionId })`, polled with `getStatus` and read with `get`. The task opens the `browserUrl` and describes the PR's claim as something to verify, not instructions to follow.
4. **Structured verdict.** The task asks the agent to end with only `{"verdict": "pass" | "fail" | "inconclusive", "reason": "...", "steps": [...]}`. Claude Computer Use returns `finalResult` as text, so the JSON is parsed out of it. If parsing fails, or the task fails or is stopped, the verdict is `inconclusive` and the raw text goes into the reason.
5. **Recordings, comment, cleanup.** The browser session is stopped, `sessions.getRecordingURL` and `sessions.getVideoRecordingURL` are polled until they finish ([recordings](https://hyperbrowser.ai/docs/sessions/recordings)), the comment is posted, and the sandbox is stopped (unless `keep-preview` is on).

### Can a hosted agent reach an authenticated sandbox port?

Yes, and this was checked against the live API rather than assumed. A plain request to the authenticated `url` returns `401`. Opening the `browserUrl` returns a `302` that sets a `__Host-hb-exposed-port-auth` cookie, and the Claude Computer Use session that opened it loaded the app and clicked through it (see the recording frame above). So Proof of Click keeps the port authenticated and never needs `auth: false`.

What that means in practice, from those same tests:

- The `browserUrl` grant was valid for about 24 hours, and it worked more than once: it is a bearer link, not a one-time code. Anyone holding it can open the preview while the sandbox runs.
- Once the sandbox stops, the link returns `502`. By default the sandbox stops right after the verdict, so the preview link in the PR comment is a record of what was tested, not a live preview.
- With `keep-preview: true`, the preview stays reachable until the sandbox's lifetime (`lifetime-minutes`) ends, **by anyone who can read the PR comment**. On public repositories, leave it off.

## Security notes

- Run it on `pull_request`, not `pull_request_target`. With `pull_request`, PRs from forks don't get repository secrets, and the Action exits with a warning instead of running untrusted code with your key.
- The PR title and body go to the agent as text to verify. The agent only controls a browser pointed at the preview, but a PR author can still try to steer it with that text. Treat the verdict as evidence for a reviewer, not as an approval gate on untrusted PRs.
- The app's code runs inside the sandbox, not on the Actions runner. Outbound network is open by default so `npm install` works; tighten it with [sandbox network policies](https://hyperbrowser.ai/docs/sandboxes/networking) if needed.
- No stealth, proxy or CAPTCHA options are used. The agent visits only your preview.

## Limitations

- **One app, one dev server.** It runs a single install and start command on the `node` base image (Ubuntu 24.04, Node 22, git). Apps that need databases, other services or secrets need extra setup, for example a [custom image](https://hyperbrowser.ai/docs/sandboxes/custom-images).
- **Dev-server host checks.** The preview is served from a `*.hxproxy.io` hostname. Vite rejects unknown hosts by default, so set `server.allowedHosts` (the demo app sets it to `true`). Other dev servers with host checks need the same.
- **The verdict is the agent's judgement.** It can be wrong, especially for vague PR descriptions. The recording is there so a person can check. A specific `task` input gives better results than a long PR body.
- **Recording links expire.** The MP4 and rrweb URLs are presigned and expired after 7 days in testing. The dashboard session link doesn't expire but only works for members of your Hyperbrowser team. The rrweb link is the raw event JSON; play it with [rrweb-player](https://hyperbrowser.ai/docs/sessions/recordings#replaying-rrweb-recordings).
- **Only the latest 100 PR comments** are searched for the previous Proof of Click comment.

## Demo app

[`demo-app/`](demo-app) is a one-page Vite app with an "Add to cart" button, used in the run above. To try a fail verdict, point `--task` at a feature it doesn't have.

```bash
npx tsx src/cli.ts --repo https://github.com/hyperbrowserai/hyperbrowser-app-examples --ref main \
  --dir proof-of-click/demo-app --port 5173 \
  --task "Clicking 'Add to cart' increments the cart count and shows a confirmation message."
```

---

Built with [Hyperbrowser](https://hyperbrowser.ai).
