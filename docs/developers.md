# For developers

How OpenForeman is built, customized, backed up and run by hand. For installing it, see the [README](../README.md).

## Adapt without losing updates

Everyone has different needs: support does not work like a developer. Three layers (details in [`CLAUDE.md`](../CLAUDE.md)):

1. **The core** (`runner/`): shared, changed by the main repository.
2. **The personal layer** (`~/.openforeman`): config, menu, home composition (`ui.stats`, `ui.today`), reflexes, views, tiles,
   cards, actions, memory. A complete feature fits in it. Free, never touched by an update.
3. **Local changes to the core**: allowed on your machine, as local commits. They are copied every night as a patch into
   `~/.openforeman/core/`, so into the backup repository.

When the main repository moves forward, the page shows "Update" (`runner/update.js`, comparison without a model). On
click: backup, merge with the local changes, trial run of the server on a copy of the data, restart. If the merge gets
stuck or the trial run fails, everything goes back to the previous state and an agent that knows the person takes over
the update.

## What this repository contains

**`runner/`** runs on each person's machine. This is where personalization lives: their dashboard, views, reflexes,
actions, memory. Claude Code agents get their terminal, files and connectors there. Connecting several people's OpenForeman instances
to each other is a separate project, for later.

## What belongs to the person: `BRIEF_HOME` (`~/.openforeman` by default)

The runner code is shared and holds nothing personal. On first launch, `~/.openforeman/` is created from `runner/template/`:

| Path | Role |
|---|---|
| `config.json` | who they are, their language, their task scopes, their collectors and their hours, their Chrome profiles, their repositories |
| `memory/` | `profile.md`, `tone.md`, `triage.md`, `playbooks/`: what OpenForeman learns from their corrections, with their consent |
| `reflexes/*.js` | their system 1 reflexes (see `runner/reflexes.js`): `{ every, run(ctx) → { data, alert, task } }` |
| `views/*.js` | their views: `OpenForeman.view({ id, label, render(el, ctx) })`, which read the data of their reflexes |
| `locales/<lang>.json` | interface translations added for them |
| `data/` | tasks, agent runs, signals… never in the code repository |

A reflex notifies and creates a task only when the key of its alert changes: same alert = silence. A reflex never
launches a model; the person launches the agent from the task.

Complete example (reflex + "Disk" view) in [`examples/`](../examples).

## Nightly backup: one data repository per person

`BRIEF_HOME` is a git repository on its own, separate from the code one. Every night (3 am by default, caught up when
the Mac wakes), `runner/backup.js` commits there if something is new, then runs `git push` if a remote is set. No model;
a notification is sent only when the backup starts failing.

```sh
node runner/backup.js setup --icloud     # a private repository in iCloud Drive, no account needed
node runner/backup.js setup --github     # or a private GitHub repository "openforeman-data" (or: setup <git url>)
node runner/backup.js                    # back up right now
node runner/backup.js status
git clone <url> ~/.openforeman                 # other machine: your data…
node runner/update.js restore            # … then your local core changes, replayed on a fresh clone of the main repository
```

Backed up: `config.json`, `memory/`, `reflexes/`, `views/`, `locales/`, and in `data/` the tasks, meetings, projects and
their journals, reminders, signals. Left out (`~/.openforeman/.gitignore`, editable): attached files, run transcripts, work
folders, search index, notification keys, logs.

## Run

```sh
cd runner
BRIEF_HOME=~/.openforeman node server.js          # http://localhost:8790 (port set in config.json)
```

Useful variables to try things without triggering anything: `BRIEF_NO_JOBS=1` (no collectors), `BRIEF_NO_REFLEXES=1`,
`CLAUDE_BIN=/usr/bin/false` (no model launched), `BRIEF_HOST=127.0.0.1`.
`runner/install.sh` installs the launchd service (macOS); Tailscale is optional.

## Install without the onboarding

```sh
./setup.sh                                   # git, the code, Node.js and Claude Code, without sudo (prints KEY=value lines)
cd runner && ./install.sh                    # launchd service started at login
```

## The video

`docs/video/openforeman.html` is the presentation video as a web page (open it in Chrome to watch it loop).
`docs/video/render.cjs` renders it frame by frame and encodes `openforeman.mp4` with ffmpeg. The README plays it from a GitHub attachment: after a new render, drop the mp4 into a GitHub comment box to get a new `user-attachments` link and paste it into the README.

## Screenshots

The README screens come from a demo OpenForeman with a fictional person, never from real data:

```sh
node docs/demo/seed.js /tmp/brief-demo
BRIEF_HOME=/tmp/brief-demo BRIEF_NO_JOBS=1 BRIEF_NO_REFLEXES=1 BRIEF_NO_BACKUP=1 BRIEF_NO_UPDATE=1 \
  CLAUDE_BIN=/usr/bin/false BRIEF_HOST=127.0.0.1 BRIEF_PORT=8799 node runner/server.js
NODE_PATH=<puppeteer-core>/node_modules node docs/demo/shoot.cjs   # -> docs/media/screen-*.png
```
