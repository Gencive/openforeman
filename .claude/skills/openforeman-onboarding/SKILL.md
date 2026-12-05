---
name: openforeman-onboarding
description: Installs OpenForeman on a person's machine and adapts it to their job - prerequisites, discovery from their connected tools, short interview, language, tone learned from their sent messages, config, views, connectors, Tailscale, backup. Triggers - "install OpenForeman for me", "install OpenForeman", "OpenForeman onboarding", "set up my OpenForeman", "adapt OpenForeman to my job", "set up OpenForeman", "installe-moi le OpenForeman".
---

# Install and adapt OpenForeman for a person

You are installing for someone who is not necessarily a developer. One step at a time, one question at a time, no
jargon. Check each step before the next one. Read `CLAUDE.md` at the root before starting (the three layers).

**Language of the interview.** Conduct the whole onboarding in the language the person writes in. Switch if they do.

**In Docker or on Linux** (`uname` does not answer `Darwin`): this is a trial. The server is already running (the
container starts it), so skip step 2's script, step 9 (service) and step 10 (phone). After writing `config.json`, tell the person
to restart the container (`docker compose restart openforeman`). See `docs/docker.md`.

## 1. Explain in three sentences, before any command

OpenForeman is a page on your Mac that lists what you have to do. Small scripts watch your tools at no cost, and you launch
a Claude agent on a task with one click. Nothing goes out in your name (Slack, mail) without your approval.

## 2. Prerequisites: one script, no password

The person may have nothing installed and no administrator rights. Never use `sudo` or Homebrew, never ask for a
password. Run:

```sh
curl -fsSL https://raw.githubusercontent.com/Gencive/openforeman/main/setup.sh | bash   # or ./setup.sh from the clone
```

If they already cloned the repository somewhere, run that clone's `./setup.sh` (it uses that folder). If they want the code
somewhere other than `~/Documents/openforeman`, put `BRIEF_DIR=<folder>` in front of `bash`. From then on, every path
in this skill is relative to the folder printed on the `BRIEF_DIR=` line.

It adds only what is missing: git (macOS command line tools), the code (in `BRIEF_DIR`), Node.js in
`~/.openforeman-runtime/node`, Claude Code in `~/.local/bin/claude` (official installer). It ends with `KEY=value` lines; act on
`NEXT`:
- `install-command-line-tools`: macOS opened a window. Tell them: "Click Install in the window that just opened, it takes a
  few minutes, tell me when it is done." Then run the script again.
- `claude-login`: OpenForeman launches its agents with this `claude` command, and it is not signed in yet. Run
  `"$CLAUDE" auth login` in the background, tell them a browser page opens and that they sign in with the same account as
  the Claude app, then check with `"$CLAUDE" auth status`.
- `onboarding`: everything is ready, go on.

From now on use the `NODE` and `CLAUDE` paths it printed (`node` may not be in the PATH). Work in `BRIEF_DIR`.

- GitHub is optional. `gh` is only for developers (pull requests) and for a backup on GitHub: never install it for
  someone who does not code.
- Do they already use OpenForeman on another machine? `git clone <their data repository> ~/.openforeman`, then
  `"$NODE" runner/update.js restore`, then go straight to step 9.

## 3. Look before you ask (read-only, a few minutes, no questions yet)

You run with the person's Claude account: you probably already have their connectors and some memory of them. Use
them so the interview confirms a draft instead of starting from a blank page. Every call here is a READ: never send,
react, accept, create or modify anything. Tell the person in one line what you are doing ("I'm looking at your
connected tools to prepare a first draft, nothing is sent or changed") and keep it short: a handful of calls per
source, recent data only (two to three weeks).

1. **What Claude already knows.** Your own context (account email, memory, `~/.claude/CLAUDE.md` if present). Note
   facts, not guesses.
2. **Which connectors exist.** The MCP tools available in this session (`claude mcp list` in a terminal). Map them:
   Slack, Gmail, Google Calendar, Granola, Atlassian (Jira/Confluence), Notion, Drive, Figma, analytics tools… Plus
   `gh auth status` and `git config user.name`.
3. **Who they are.** Slack: their own profile (name, title, time zone). Gmail or Calendar: their address and name. GitHub
   (`gh api user`): their login, which goes into `github.logins`.
4. **What they work on.** Calendar, last two weeks: recurring meetings and who is in them (team, role, rituals).
   Slack: the channels they post in most (topics, team). Jira: projects with issues assigned to them. GitHub: repositories
   they pushed to recently (`gh search commits --author=@me --sort=committer-date -L 50 --json repository`), which become
   `github.repos`; none means they probably do not code. Granola: titles of recent meetings.
5. **Which language(s) they write in**, from their sent messages (step 6 reads them anyway) and the system locale.

From this, draft: first name, role, team, company, language, the tools they live in, 2 to 4 scopes (their big topics),
what they seem to monitor by hand, whether they code. Keep only what the data supports.

## 4. Language

Propose the language you found ("You mostly write in French: shall I set up your OpenForeman in French?") and let them
change it. Default is English. Shipped: English, French, German, Portuguese. Anything else is possible.

Write it as `lang` (ISO code like "en", "fr", "de", "pt", "es") in `~/.openforeman/config.json`.

If the language is not shipped:
- run `"$NODE" runner/tools/i18n.js missing <lang>`;
- write the translations yourself into `~/.openforeman/locales/<lang>.json`: a JSON object, English string → translation, keep
  the `{placeholders}` unchanged. The interface is then translated from the first launch;
- the server also completes missing strings by itself at startup.

Everything you write for the person from now on must be in that language: scope labels and hints in `config.json`,
`memory/profile.md`, `memory/tone.md`, `memory/triage.md`, the labels of their views, cards and tiles, and the outputs of
the job prompts. In particular, `tone.md` describes how the person writes in THEIR language(s).

## 5. Interview: confirm the draft, then ask only what is missing (the core of the onboarding)

Show the draft from step 3 in a few short lines ("Here is what I understood: …") and ask them to correct it in one go.
Then ask, one at a time, only what the data could not answer:
1. First name, role, team: only if not found.
2. Tools they open first: only those you did not see.
3. What they monitor that they would like to stop checking themselves (propose what you spotted: review requests, a
   ticket queue, a channel…).
4. **Always ask:** what would they like to delegate to an agent, and what must it never do alone? Never infer this.
5. Their big topics (scopes): propose the ones from step 3, let them rename, merge or add.
6. Do they want OpenForeman on their phone? (skip in Docker)

Do not invent: if an answer is missing, ask. Do not copy a dev's config for someone in support. If no connector is
available, fall back to asking every question.

## 6. Tone: learn it from their sent messages, automatically

`memory/tone.md` is how agents write on their behalf (Slack replies, mail drafts). Do not ask them to describe their
style: read it.

- **If Slack and/or Gmail are connected**: read 30 to 60 of their own recent messages, read-only. Slack: search messages
  from them (`from:me`), in DMs and channels, over the last weeks. Gmail: `in:sent`, newer_than:30d. Prefer messages
  they typed (not forwards, not automated mails). Then write `tone.md`, in their language(s), under the size ceiling
  of `runner/memory.js`:
  - 5 to 10 short rules: length, greeting and sign-off (or none), formal or informal address (tu/vous, du/Sie…),
    emoji, punctuation, language per context (e.g. French with the team, English with external people), how they
    say no, how they ask for something;
  - 3 to 5 short real examples that show the style, with names, figures and anything confidential replaced by
    neutral placeholders. Pick ordinary messages, never sensitive ones.
  Show them the rules (not the raw messages) and ask "Does that sound like you?". Adjust from their answer.
- **If neither is connected**: say why it matters ("so that the drafts sound like you, I read your sent messages; I
  can't, because Slack/Gmail is not connected"), and offer to connect them now: claude.ai → Settings → Connectors
  (they click, you cannot do it for them). Once connected, restart Claude Code if the tools do not show up, then do the
  step above. If they decline: ask for two or three messages they really wrote and learn from those; if they give none,
  leave `tone.md` as is (OpenForeman will learn it from their corrections).

Never copy message contents anywhere else than `tone.md`, and never paste them into the chat.

## 7. Write their personal layer (`~/.openforeman`)

`~/.openforeman` is created from the template as soon as the runner is loaded (`"$NODE" runner/update.js smoke` is enough). Then:
- `config.json`: `user`, `lang` (step 4), `scopes` (their topics, the first one is the default), `slackWorkspace`, `jobs` (the `inbox`
  collector suits everyone; add a job-specific collector only if they ask), `agentRules` (what an agent must never do
  alone, step 5 question 4), `github.repos` and `github.logins` from step 3 (empty if they do not code).
- **Their home**: this is the screen they will see every morning, it must speak about THEIR job, not a dev's.
  Compose it with `ui.stats` (their 2 to 4 key numbers: their own `OpenForeman.stat`, plus `board` and `agents` if useful to them)
  and `ui.today` (their `OpenForeman.card` cards first, then the useful core blocks: `inbox`, `focus`, `agenda`).
  Remove everything they did not mention. Complete model: `examples/views/disk.js`.
- `ui.menu`: only the entries useful to their job. Someone who does not code needs neither `code` nor `android`:
  for example `["today", "board", "<their view>", "agents", "journal"]`. `ui.home`: the view they want to see on arrival.
- `memory/profile.md`: what discovery and the interview taught you, in a few lines (role, team, tools, what matters,
  what they expect from a deliverable). `memory/tone.md` is written in step 6.
- Core ids: menu `today`, `board` (Tasks), `agents`, `code` (projects and pull requests), `android` (app metrics),
  `journal` (week and meetings); tiles `board`, `agents`, `prs`, `android`; blocks `inbox` (messages to reply to,
  needs the `inbox` collector in `jobs`), `focus` (what is waiting for you), `digest`, `agenda`. Their view must be in
  `ui.menu` to appear. `ui.stats` and `ui.today` replace the default lists: name everything they keep.
- A card goes in the wide column by default; `side: true` for a small reminder card in the right column.
- For what they monitor most (step 5 question 3): the reflex that collects the data in `reflexes/`, then in `views/` the tile,
  the home card and the detail screen that show it, and in `actions/` the button if one is needed (models:
  `examples/`). As long as access to their tool is not connected, the reflex returns empty data and the card says so
  ("to connect: …"): never invent numbers. A reflex never launches a model: it reads, compares, and alerts only when
  something changes. If an API token is needed: macOS keychain (`security add-generic-password`), never in a file.

If their need does not fit in `~/.openforeman`, you may change the core on their machine: rules in `CLAUDE.md` (layer 3).

## 8. Connectors (MCP)

You already know from step 3 what is connected. OpenForeman relies on the claude.ai connectors: Slack, Gmail, Google
Calendar, and depending on the job Granola, Atlassian, Notion, Drive. Propose only the missing ones that their job
needs, saying what each one would bring ("with Jira connected, your assigned tickets show up as tasks"). They are
authorized in claude.ai → Settings → Connectors (they click, you cannot do it for them). Check each new one with a
simple read.

## 9. Install the service

`cd runner && NODE="$NODE" CLAUDE="$CLAUDE" ./install.sh`: service started at login (no password needed). If the script says a service with the same name exists,
run again with `BRIEF_LABEL=local.openforeman-2 ./install.sh`. Open the page, check that it responds, take a screenshot
and show it to them: do the menu and the home match what they described? Fix until they do.

## 10. Phone (only if they said yes)

Tailscale on the Mac and on the phone, same account (Mac App Store and phone app store, no admin password; they sign in themselves).
Run `./install.sh` again: it prints the HTTPS address to open on the phone, then "Add to Home Screen".
In the page: "Enable notifications".

## 11. Backup

Their tasks, memory and adaptations are committed every night; pick where they go:
- **No GitHub account (most people):** `"$NODE" runner/backup.js setup --icloud`. A private repository in their iCloud Drive
  (`OpenForeman/openforeman-data.git`), synced by macOS. If iCloud Drive is off, the command says how to turn it on.
- **They have GitHub:** `"$NODE" runner/backup.js setup --github` creates their private `openforeman-data` repository.

Check with `"$NODE" runner/backup.js status`. Tell them: this is what lets you rebuild everything on another Mac.

## 12. Show them, in two minutes

Add a task, launch an agent on it, read the answer, approve a draft. Where to change something: "ask Claude Code in this
folder". The "Update" banner appears when OpenForeman evolves: one click, their adaptations are kept.

Before concluding: `"$NODE" runner/update.js smoke` must answer `ok: true`, and `curl -s localhost:<port>/api/me` must
show their reflexes without error.

End with a short recap: what is installed, what is left to authorize on their side, and what you adapted for them.
