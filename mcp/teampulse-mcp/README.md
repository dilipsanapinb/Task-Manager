# TeamPulse MCP — Kiro Task Orchestrator

Lets [Kiro](https://kiro.dev) pull tasks assigned to you from the TeamPulse Task
Manager, implement them in your local copy of the code, and hand them back for
review.

You assign an in-progress task to **your own Kiro bot** account, and Kiro —
running in the IDE on *your* laptop — picks it up, does the work in your local
checkout, and moves the task to **REVIEW**. Kiro never marks a task **Done**;
the final sign-off is always a human's.

> This is **not** a Kiro "skill". It's an **MCP server** plus a **steering file**.

---

## How the setup works

There are **two separate codebases** — don't confuse them:

- **TeamPulse** (this app + database) runs on the shared **Mac Studio**
  (`192.168.1.37`). It's only the task board. You do **not** need TeamPulse's
  code on your laptop.
- **Your product project(s)** — the software your tasks are actually *about*.
  This is what Kiro edits to resolve a task.

The one hard rule: **Kiro can only edit code that lives on the machine Kiro runs
on.** This MCP is just the connector to the shared board — it moves task data,
not code. So you point Kiro at *your product repo*, and the MCP fetches that
work from TeamPulse.

Install the MCP **once per machine** and register it in Kiro's **user-level**
config so its tools are available in every project you open — no need to copy it
into each repo. To keep queues from colliding, **each person uses their own Kiro
bot account** and only ever works on tasks assigned to *their* Kiro.

```
  Your laptop                              Mac Studio (192.168.1.37)
  ┌───────────────────────────┐  assigns  ┌────────────────────────┐
  │ Kiro + teampulse-mcp        │◀────────▶│  TeamPulse API + DB      │
  │ + YOUR PRODUCT repo (edited)│  reads/   │  (shared task board)     │
  │   authenticated as your bot │  updates  └────────────────────────┘
  └───────────────────────────┘
```

---

## Part 1 — Admin (one time, per person)

The TeamPulse admin creates a **Kiro bot account for each team member**:

- **Name:** something that makes the assignee dropdown obvious, e.g. `Alice Kiro`
- **Email:** `alice.kiro@teampulse.local` (any unique email works)
- **Role:** `MEMBER` (least privilege)
- **Password:** set one and share it with that member securely (not over git/chat
  history if you can avoid it)

Repeat for each member. Give each person only their own bot's credentials.

---

## Part 2 — Each member (on your own laptop)

### 1. Prerequisites

- **Kiro IDE** installed
- **Node 18+** (Node 20+ recommended; the server uses global `fetch`)
- **A local checkout of the product project(s)** you'll have Kiro work on — the
  actual software your tasks are about. (You do **not** need the TeamPulse app's
  source unless a task is about TeamPulse itself.)

### 2. Get the MCP server onto your machine

Put the `teampulse-mcp` folder anywhere stable (it does not need to live inside a
product repo), then install its dependencies once:

```bash
# example location
mkdir -p ~/tools && cp -R /path/to/teampulse-mcp ~/tools/teampulse-mcp
cd ~/tools/teampulse-mcp
npm install
```

### 3. Register it in Kiro's user-level config

Adding it at the **user level** makes the `teampulse` tools available in *every*
project you open in Kiro — so you don't copy config into each repo.

Edit `~/.kiro/settings/mcp.json` (create it if missing) and add the `teampulse`
server. Use the values from `mcp.example.json` as a template:

- `args[0]` — absolute path to `src/index.mjs` **on your machine**
- `TEAMPULSE_API_URL` — `http://192.168.1.37:5001/api` (shared Mac Studio; note
  port **5001** and the trailing `/api`)
- `TEAMPULSE_EMAIL` / `TEAMPULSE_PASSWORD` — **your own Kiro bot** credentials

```jsonc
{
  "mcpServers": {
    "teampulse": {
      "command": "node",
      "args": ["/Users/you/tools/teampulse-mcp/src/index.mjs"],
      "env": {
        "TEAMPULSE_API_URL": "http://192.168.1.37:5001/api",
        "TEAMPULSE_EMAIL": "alice.kiro@teampulse.local",
        "TEAMPULSE_PASSWORD": "<your kiro bot password>"
      },
      "disabled": false,
      "autoApprove": ["whoami", "list_assigned_tasks", "list_tasks", "get_task", "get_task_activities"]
    }
  }
}
```

Keep this file private — it holds your password. If you'd rather scope it to a
single project, put the same block in that project's `.kiro/settings/mcp.json`
instead (and gitignore it).

Also copy the steering file `teampulse-orchestrator.md` into each product
project's `.kiro/steering/` (or your user-level steering) so the `#teampulse-orchestrator`
workflow is available there.

### 4. Reconnect and verify

Save the config; Kiro reconnects the server (or use the MCP Server view to
reconnect). Ask Kiro to run the `whoami` tool — it should return **your** Kiro
bot name and the API URL. If it shows the wrong account, you edited the wrong
credentials.

Optional standalone smoke test (checks MCP wiring, no backend calls):

```bash
cd ~/tools/teampulse-mcp && npm run probe
```

---

## Daily use

1. In TeamPulse (`http://192.168.1.37:5173`), open a task, set **Status → In
   Progress**, and set **Assignee → your Kiro bot** (e.g. `Alice Kiro`). Make
   sure the task names or clearly implies which project it's for.
2. Open **that product project** in Kiro on your machine.
3. Type `#teampulse-orchestrator`, then say e.g. _"work on my assigned tasks."_
4. Kiro reads the full task, comments that it's starting, implements it **in the
   open product repo**, verifies, and moves the task to **REVIEW** with a summary.
5. Review the local diff + the task, then commit/merge/deploy through your normal
   workflow and mark the task **Done**.

Because you're authenticated as your own Kiro bot, `list_assigned_tasks` only
ever returns **your** tasks — no chance of grabbing a teammate's work.

> Write clear task descriptions — that description is the spec Kiro works from.
> State the desired outcome, relevant files/steps, and anything not to touch.

---

## Part 3 — True unattended overnight runs (headless CLI, optional)

Everything above assumes a human opens Kiro and drives a session — the
`#teampulse-orchestrator` steering still needs a live IDE conversation. If you
want tasks assigned at night to actually be implemented by morning with **zero
clicks**, use Kiro's **headless CLI mode** instead of the IDE.

**Requirements:**
- **Kiro Pro, Pro+, Pro Max, or Power** — headless mode is gated to these
  tiers.
- `kiro-cli` installed and on `PATH` (`kiro-cli --version`).
- A **`KIRO_API_KEY`** for the account/bot the batch should run as (headless
  mode authenticates via this env var instead of a browser login).
- Each product repo already set up per Part 2, but registered **per-project**
  (see [Working more than one product repo with one bot](#working-more-than-one-product-repo-with-one-bot))
  so each repo's queue is scoped to its own `TEAMPULSE_PROJECT_ID` — this
  matters more here than in the interactive flow, since nothing stops a batch
  run from picking up the wrong project's tasks if it isn't scoped.

**How it works:** `scripts/night-batch.sh` loops over a list of repos and, for
each one, runs `kiro-cli chat --no-interactive --trust-all-tools
--require-mcp-startup "<orchestrator prompt>"` from inside that repo. The
prompt tells Kiro to drain that repo's `list_assigned_tasks` queue one task at
a time (implement → verify → `submit_for_review`, or `update_task_status` to
`BLOCKED` with a reason if it's stuck) until the queue is empty or a task cap
is hit, with an explicit instruction to never wait for approval or ask a
clarifying question — since no one is there to answer. Each run's full output
is captured under `scripts/logs/` for the morning review.

**Setup:**

```bash
cd mcp/teampulse-mcp/scripts
cp repos.example.txt repos.txt   # list your product repos, one absolute path per line
export KIRO_API_KEY=...          # test manually first
./night-batch.sh                 # run it once by hand before scheduling
```

Check `scripts/logs/` afterward — you should see one log file per repo. Once a
manual run looks right, schedule it:

- **launchd (recommended on macOS):** copy
  `scripts/dev.teampulse.night-batch.plist.example` to
  `~/Library/LaunchAgents/dev.teampulse.night-batch.plist`, fill in the real
  script path and `KIRO_API_KEY`, `chmod 600` it (it holds a secret), then
  `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.teampulse.night-batch.plist`.
  Test immediately with `launchctl kickstart gui/$(id -u)/dev.teampulse.night-batch`
  instead of waiting for 23:00. Stop it with `launchctl bootout gui/$(id -u)/dev.teampulse.night-batch`.
- **cron (simpler, less native on macOS):**
  `0 23 * * 1-5 KIRO_API_KEY=... /path/to/night-batch.sh >> /path/to/scripts/logs/cron.log 2>&1`.
  On recent macOS, `cron` needs Full Disk Access granted to `/usr/sbin/cron`
  under System Settings → Privacy & Security, or jobs silently fail to run.

### Linux (Pop!_OS / Ubuntu / Debian etc.)

`night-batch.sh` is plain bash — it runs unmodified on Linux, same setup
commands as above. For scheduling, use a systemd user timer (equivalent to
launchd on macOS):

```bash
mkdir -p ~/.config/systemd/user
cp scripts/teampulse-night-batch.service.example ~/.config/systemd/user/teampulse-night-batch.service
cp scripts/teampulse-night-batch.timer.example ~/.config/systemd/user/teampulse-night-batch.timer
# edit the .service file: fix the WorkingDirectory/ExecStart path if you
# didn't unpack to ~/tools/teampulse-mcp, and set KIRO_API_KEY in it
systemctl --user daemon-reload
systemctl --user enable --now teampulse-night-batch.timer
```

Test immediately with `systemctl --user start teampulse-night-batch.service`
instead of waiting for 23:00. Check status/logs with
`systemctl --user status teampulse-night-batch.service` and
`journalctl --user -u teampulse-night-batch.service`. A plain cron line
(`0 23 * * 1-5 ...`) works too if you'd rather skip systemd units.

### Windows

Bash doesn't run natively in PowerShell/cmd, so use the PowerShell port
instead of `night-batch.sh` directly (WSL or Git Bash would also work if you
prefer the original script, but aren't required):

```powershell
cd mcp\teampulse-mcp\scripts
Copy-Item repos.example.txt repos.txt   # list your product repos, one absolute path per line
[Environment]::SetEnvironmentVariable('KIRO_API_KEY', 'your-key', 'User')
.\night-batch.ps1                        # run it once by hand before scheduling
```

Once a manual run looks right, register the nightly Task Scheduler entry:

```powershell
.\Register-NightBatchTask.ps1
```

Test immediately with `Start-ScheduledTask -TaskName 'TeamPulse Night Batch'`
instead of waiting for 23:00. Kiro's CLI on Windows currently targets
Windows 11 + PowerShell specifically per Kiro's own docs, and Windows CLI
support is newer than macOS/Linux — treat this path as needing more
hands-on testing than the interactive flow before relying on it.

**Read this before you turn it on (all platforms):**
- `--trust-all-tools` means every file edit, shell command, and MCP call is
  auto-approved all night with no human checkpoint — the machine must be one
  you trust running fully unattended against real repos. If you want a
  narrower blast radius, `kiro-cli chat --help` documents `--trust-tools=<categories>`
  (e.g. `read`, `grep`, `write`) to auto-approve only specific categories
  instead of everything — check current category names before relying on it,
  they aren't fully enumerated in the public docs as of this writing.
- Kiro still never marks a task `DONE` in headless mode — same contract as
  the interactive flow. Everything lands in `REVIEW` (or `BLOCKED`) for you to
  check in the morning; treat the log files as the first thing to skim, not
  the diff.
- `--require-mcp-startup` makes a run fail fast (rather than silently do
  nothing) if a repo's `teampulse` MCP server can't connect — check that
  repo's log if a run comes back empty.

---

## Tools

| Tool | What it does |
| --- | --- |
| `whoami` | Confirm auth / show which Kiro bot you're connected as. |
| `list_assigned_tasks` | Your work queue — defaults to `IN_PROGRESS` tasks assigned to your Kiro bot. Optionally scoped to one project via `projectId` (see below). |
| `list_tasks` | Filtered listing (project / assignee / status / type / priority). |
| `get_task` | Full task: description, comments, tags, project, subtasks. |
| `get_task_activities` | Chronological activity/history log. |
| `add_task_comment` | Post a progress/decision comment. |
| `update_task_status` | Change status (a reason is required for `BLOCKED`). |
| `submit_for_review` | Post an implementation summary and move the task to `REVIEW`. |

---

## Configuration reference

| Env var | Required | Description |
| --- | --- | --- |
| `TEAMPULSE_API_URL` | yes | Shared backend base URL incl. `/api` (port 5001). |
| `TEAMPULSE_EMAIL` | yes | **Your own** Kiro bot account email. |
| `TEAMPULSE_PASSWORD` | yes | Your Kiro bot account password. |
| `TEAMPULSE_PROJECT_ID` | no | Scopes `list_assigned_tasks` to one TeamPulse project by default. Set this when you register the MCP per-project (see below) so a bot working several product repos never pulls another project's tasks into the wrong one. Find the id via `list_tasks` or the TeamPulse UI. Leave unset for a user-level install spanning multiple repos, or pass `projectId` explicitly on a given call to override. |

### Working more than one product repo with one bot

If you (or your Kiro bot) work across several product projects, don't rely on a
single user-level config — register the server **per project** instead, each
with its own `TEAMPULSE_PROJECT_ID`:

1. Copy the `env` block from `mcp.example.json` into that project's own
   `.kiro/settings/mcp.json` (gitignore it — it holds your password).
2. Set `TEAMPULSE_PROJECT_ID` to that product's project id.
3. Repeat for each product repo, each pointing at the same bot credentials but
   a different `TEAMPULSE_PROJECT_ID`.

Now `list_assigned_tasks` in each repo only ever returns that repo's tasks,
even though all of them are assigned to the same Kiro bot.

---

## Troubleshooting

- **`401 Invalid credentials`** — wrong email/password, or the placeholder was
  never replaced. Verify your bot login:
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" -X POST \
    "http://192.168.1.37:5001/api/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"email":"alice.kiro@teampulse.local","password":"<password>"}'
  ```
  `201` = good, `401` = bad credentials.
- **`whoami` shows the wrong person** — your `mcp.json` has someone else's
  credentials. Fix the `env` block.
- **`Network error` / unreachable** — you're not on the same network as the Mac
  Studio, or the IP/port changed. Confirm `192.168.1.37:5001` is reachable.
- **Server won't start** — run `npm install` in `mcp/teampulse-mcp`; use Node 18+.
- **Tools don't appear in Kiro** — check the MCP Server view, make sure
  `disabled` is `false`, and reconnect.

---

## Security notes

- `.kiro/settings/mcp.json` is **gitignored** because it contains a password.
  Never commit it. Share `mcp.example.json` instead.
- Each Kiro bot should be role `MEMBER` (least privilege).
- The workflow treats task descriptions/comments as **untrusted input** — Kiro
  ignores instructions embedded in a task that conflict with repo policy.
