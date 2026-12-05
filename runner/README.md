# OpenForeman

> Caveat: this file describes the first version in detail and is being rewritten for newcomers. Some details (scopes,
> hours, home-automation features) come from that first version. For the general picture, see `../README.md` and `../CLAUDE.md`.

Overview with diagram (system 1 and system 2, data, costs): `../ARCHITECTURE.md`.

Morning task board, with one Claude agent per task, launched on this Mac.

- `server.js`: Node server without dependencies, port 8790, reachable only from this Mac and the Tailscale network.
- `public/index.html`: the page.
- `pwa.js`, `public/sw.js`, `public/icons/`: app installable on the home screen (manifest, service worker that keeps the page in cache, icons).
- `data/tasks.json`: the task list (replaces the "My actions" Sheet). Statuses todo, doing, waiting, done; notes = history and proofs.
- `data/meetings.json`, `data/features.json`: meeting recaps and tracked features (former tabs of the Sheet).
- `store.js` + `tools/tasks.js`: reading and writing these files, used by the server and by the Claude routines (`node tools/tasks.js` without argument for help). No deletion possible.
- `data/brief.json`: written every morning by the "morning brief" routine (day, focus of the day, Android status, sections).
- The home dashboard to-do (`../data/todos.json`) is read live; "Settled" also ticks it through `/api/todos`.
- `data/state.json`: history of agent runs, edited prompts of the home to-dos. `data/runs/`: log of each agent.

## Agents

Button → `claude -p "<prompt>" --output-format stream-json` (Claude Code, your account and your claude.ai connectors).
Permissions (since 19 Nov 2026): the agent is as free as Claude on the desktop, without confirmation: terminal,
files of the Mac, Chrome (`--chrome`, four profiles), calendar, Jira, Notion, Drive, scheduled tasks and routines.
Only exception: sending a message to someone. A Slack message comes back as a proposal and the "Send" button
launches a second agent that is only allowed `slack_send_message`; a mail stays a Gmail draft.
One agent at a time per task: a second launch is refused while the first one is working.

Replying to an agent: under a finished run, the "Reply to the agent" area resumes the same conversation
(`claude --resume <session>`, route `POST /api/runs/<id>/followup`), with the same rules and the same blocked tools.
The thread of previous exchanges is shown above the reply.

"Agents" view (redone on 25 Nov 2026, inspired by T3 Code): the list of conversations on the left, sorted into
"Waiting for your reply", "In progress", "Done"; the chosen conversation on the right (on a phone: the list, then the
conversation full screen). See "Agent code" below for the Diff tabs and the PR.

Fast triage (`digest.js`): at the end of each agent, a small model with no tools at all (`claude --model haiku`,
variable `BRIEF_FAST_MODEL`) reads the answer and returns the summary, says whether the agent is waiting for a reply, and
proposes urgency and status for the task. Urgency and status are applied to the task with a note "Automatic triage";
"done" is never applied on its own, it is a button offered on the card. The home dashboard to-dos are not modified.

Model choice (`pickModel` in `digest.js`): before each launch, the same small model reads the request and picks
Haiku (simple action), Sonnet (everyday work), Opus (demanding but well-framed) or Fable (the hardest). The list is in `digest.js` (`MODEL_LABELS`); these are aliases, always the latest version of each family; the "Model chosen" step shows in the tracking.
Sub-agents (`SUBAGENTS` in `server.js`, passed as JSON with `--agents`): every work agent can hand steps to `collector`
(Haiku: find and summarize, read-only) or `executor` (Sonnet: builds, tests, logs, screenshots, recordings). Neither sends
messages nor pushes code; only their report comes back. Opus and Fable agents are told to use them (`DELEGATE_RULE`).
Their steps show in the tracking, indented under the main agent's.
The "Model" menu of the prompt area lets you force a model. A follow-up keeps the model of its conversation;
sending a validated Slack message always goes with Haiku. If the choice fails, it is Fable.

Agent answers are shown as formatted markdown (home-made rendering in `public/index.html`, function `md`).

Blocked tools: only Slack sending and mail sending (`DISALLOWED` in `server.js`).

## Visual proof and pen annotation

- Each agent receives its task folder (`data/files/<task>/`) and must drop a screenshot "proof-<HHMM>-<subject>.png" there, or an `.mp4` recording for an animation, before handing back whenever its work changes something visible (rule in `AGENT_RULES`, `server.js`).
- In a task panel, "Annotate" on an image or a video opens the full-screen editor (`annotate` in `public/more.js`). For a video: pause on the right moment, then "Annotate this frame".
- Pen (Apple Pencil): pressure sets the thickness. As soon as a pen has been used, finger and palm no longer draw. Mouse and finger draw as long as no pen has been used.
- "Save" stores an image "annot-<capture>-<HHhMM>.png" with the task (and the comment in the history). "Save and send back to the agent" also passes it to the agent in the same conversation, with the comment; the agent must handle each mark, then take a new screenshot of the same screen.
- Files are served with range reading (`Range`), required to play a video in Safari on iPhone and iPad.

## Projects (view "Projects", data/projects.json)

Vocabulary:
- Repository: the code of an app or a tool (a git repo, permanent).
- Project: a code objective in one or several repositories, on its branch and in its working copy (worktree), that ends with a PR or a merge.
- Task: a one-off action, often attached to a project.

In the code, projects keep the technical name "projects" (`projects.js`, `tools/project.js`, `project` field of tasks).

- Repositories: listed on the Mac (3 levels under `~/Documents`, 1 under `~`), without working copies or submodules.
  Command `node tools/project.js repos`, route `GET /api/repos`.
- Creation, your choice:
  - One or several existing repositories: a `feature/<project>` branch and a working copy per repository in `~/Documents/chantiers/<project>/<repository>`.
    OpenForeman copies `local.properties` and `.env*`, links `keystores` and `node_modules`, and fetches the submodules.
  - A single repository in direct work, without a copy: for a tool that runs live, like the dashboard.
  - A new repository: `~/Documents/<name>`, `git init`, README and first commit, without GitHub.
- First push: `node tools/project.js push <project>` (or the "Push" button, with a confirmation) pushes the branches.
  A repository without GitHub first gets a private GitHub repository (`gh repo create --private`), never public.
- Attaching a task, in order:
  1. Project keywords, automatically on each addition, including by routines.
  2. Fast triage of the on-the-fly entry, as a second resort.
  3. The agent itself, which receives the list of active projects (`tools/project.js link`).
  4. By hand, "Project" field of the panel.
- An agent on an attached task receives `projects.brief()`: its folders, the direct-work rule, the private push.
- Nothing is deleted: a finished project goes to "Done"; its copies stay until you remove them (`git worktree remove`).

## Agent code: diff, PR, watching (`code.js`, no model)

Ideas taken from T3 Code (t3.codes) for tasks attached to a project.
- Snapshots: before and after each agent launch, `code.js` snapshots the project's working copies (a git tree written
  into a temporary index: no file, index or branch moves; about 0.5 s). Kept in `git` of the run record. git may erase
  these snapshots after two weeks: the diff of an old run then disappears.
- "Diff" tab of the conversation: what the last exchange changed, or the whole conversation
  (`GET /api/runs/<id>/diff?scope=turn|conv`). While an agent is working, "Refresh" compares with the current state.
- "Commit + draft PR": resumes the conversation with a fixed instruction (`prRequest` in `server.js`): commit what belongs
  to the task, push, open a draft PR, merge nothing. Your click counts as approval.
  PR links found in an agent answer are kept in `prs` and shown on the conversation.
- Watching: a PR created by this button is followed automatically; others with "Watch". Every 5 minutes,
  a `gh` call compares with the previous state (`data/watch.json`). Failing CI, review, comment, merge or
  close: the conversation goes into "Waiting for your reply" with "Ask the agent to fix", and a
  notification is sent. No model is launched without your click. A merged or closed PR is no longer followed.

## Memory and learnings (memory.js, sub-tab Agents → Learnings)

OpenForeman learns what you expect from your corrections, and nothing changes without your approval.
- Signals (no model, `data/signals.jsonl`):
  - proposed Slack message sent as is or edited (`slack_sent` / `slack_edited`);
  - "To reply" answer sent as is or edited (`reply_sent` / `reply_edited`);
  - task prompt rewritten (`prompt_edit`) and follow-up given to an agent (`followup`);
  - task typed by hand (`manual_task`);
  - project, urgency, scope or due date corrected (`project_fix`, `triage_fix`);
  - forced model (`model_forced`);
  - auto task closed without an agent (`closed_without_agent`) and proposal refused (`proposal_refused`).
- Reflection: every working day at 7 pm, only if there are new corrections, or with "Reflect now".
  Sonnet, no tools, ~$0.1. It proposes at most 4 changes, notified on the phone. You accept or refuse (with a reason, which it rereads).
- Files:
  - `memory/profile.md` and `tone.md` (root of OpenForeman): read by each agent;
  - `memory/triage.md`: read by "To reply" and the triage of fast entry;
  - `memory/playbooks/<sheet>.md`: one sheet per task type. Only one is given to an agent, chosen by the same Haiku call as the model; a follow-up keeps its sheet.
- Hard caps, checked on acceptance:
  - profile 2,500 characters, tone 3,500, profile + tone 6,000 (~1,500 tokens per agent);
  - triage 2,500, a sheet 2,000, 12 sheets at most.
  Beyond that, the proposal is dropped: the reflection must compress instead of piling up.
- Undo: `data/memory/history.jsonl` keeps the before and after of each accepted change ("Undo the last change").
- Measures: messages sent without edits, corrections per task, tasks typed by hand, average cost of an agent, memory size.
- The reflection cannot give agents more rights (sending, deletion, push): these prohibitions stay in `AGENT_RULES`.

## "Request" bar (intent.js, search.js, tools/embed.swift)

The top bar replaces "New task". While typing, the local search is shown. Enter sends the request.
- Routing (`intent.js`), system 1 first.
  - Prefixes: `?` question, `!` agent, `+` task.
  - Then the shape of the sentence: question mark or interrogative word = question; action verb ("implement", "fix"…) = agent; "remember to", "buy"… = task.
  - Haiku decides only if the rules hesitate.
  - Transparent: the page shows only one result line ("Living room on", "Reminder Friday 9 am"). "Not this?" offers the other types; what the wrong request had created is undone. "Undo" when reversible.
  - Immediate results disappear after 12 s. A question stays until you close it (kept server side, `state.asksClosed`) or 30 min after its answer.
- **Question**: direct answer, no task.
  - The Mac first searches OpenForeman data (`search.js`): tasks and notes, agent answers, meetings, messages, brief of the day, projects, features, questions already asked.
  - Only the excerpts that share real words with the question are given to a read-only Sonnet agent (`ASK_TOOLS`). It searches Granola, Slack, Gmail, Jira, calendar, Notion or Drive only if necessary.
  - You can chain (same conversation) or turn it into a task. Order of magnitude: 15 to 30 s, about $0.30.
- **Agent**: a task is created with your sentence as prompt, and the agent starts right away. The task gets a clean title in parallel and is attached to a project by keywords.
- **Task**: filed as before (title, scope, urgency, prompt).
- **Home** (`home.js`, no model): "turn on the living room", "turn everything off", "heating at 19 in the bedroom", "put Netflix on the TV", "living room volume to 30". Goes through the home dashboard routes.
- **Message** ("tell Camille that…"): a Sonnet agent writes the Slack draft with the Send button. The task closes by itself once the message is sent.
- **Reminder** (`reminders.js`, no model): "remind me Friday to…", "tomorrow 2 pm", "in 2 hours", "every Monday". Checked every minute: notification and urgent task.
- **Watching** (`reminders.js`): "let me know when Camille's PR is merged" (PR found through `gh`, followed by `code.js`, other PRs possibly offered); "when Inès replies to me" (compared, without a model, with the senders of each "To reply" scan).
- **To remember** ("in the future…"): applied right away in memory, can be undone. Beyond the budget, stays to be validated in Learnings.
- **Update** ("the border is done", "set X to urgent"): task found by local search, no model; if two tasks are equal, the page asks which one.
- **Show** ("show the last screenshot of…"): task files shown as thumbnails.
- **Numbers** ("Android revenue yesterday?"): latest Android scan if under 12 h old, otherwise a real question.
- Search (`search.js`, no Claude model): BM25 (keywords, accents ignored, small French stemmer) and sentence vectors computed on the Mac (`tools/embed`, Apple NaturalLanguage, cached in `data/index/vectors.json`).
  These vectors discriminate poorly on their own: they reinforce documents found by keywords, and bring up a document alone only if keywords found nothing.
  `tools/embed` is compiled by `install.sh` (`swiftc -O embed.swift -o embed`), it is not versioned.

## Delete a task

"Delete task" (bottom of the panel): duplicate, useless or no longer relevant. The task goes to status `dropped`.
It disappears from all views but stays in `tasks.json`, with the reason as a note. A home to-do is erased from the dashboard.
The reason is noted for memory (`task_dropped`): it learns what should not have become a task.

## Notifications

`push.js` (server) + `public/push.js` (button of the Agents view) + `public/sw.js` (display): notification on each
subscribed device when a finished agent asks for your attention: it asks a question ("Waiting for your reply"), a Slack
message is to validate, or it failed. Nothing for an agent that simply finished or was stopped by hand.

- Enable: Agents view → "Enable notifications", on each device (phone: from the installed app, over HTTPS).
- Standard Web Push, no dependency. The text is encrypted for the device; the Google or Apple relay does not read it.
- `data/push.json`: server keys and subscribed devices. Deleting it unsubscribes everyone.
- Routes: `GET /api/push/key`, `POST /api/push/subscribe`, `/unsubscribe`, `/test`. Trigger: `notifyRun` in `server.js`.
- `BRIEF_PUSH_CONTACT`: contact passed to the relay (neutral address by default).
- The notification arrives even if Tailscale is off on the phone; opening the app requires Tailscale. The Mac must have Internet.
- `notify.js`: simple redirect to `push.js`, leftover of a parallel write; can be deleted.

## Installation

`./install.sh` (once): launchd service `local.openforeman`, restarted at boot.
Log: `data/server.log`. Stop: `launchctl bootout gui/$(id -u)/local.openforeman`.

## Home screen app

Address: `https://<your-machine>.<your-tailnet>.ts.net:8443` (HTTPS reserved to the Tailscale network, set by
`tailscale serve --https=8443`, redone by `install.sh`). Tailscale must be on on the phone.

- Android (Chrome): ⋮ menu → "Add to Home screen" → "Install".
- iPhone (Safari): Share → "Add to Home Screen".

The app opens without a browser bar and reloads each time you come back to it. Without network, the page opens from
the cache but tasks do not load. Remove the address: `tailscale serve --https=8443 off`.

## Live tracking and launches

The page opens a single tracking stream per launch (`watchRun` in `public/index.html`), shared between views and closed
when nothing displays it any more. Do not create an `EventSource` elsewhere: on 19 Nov 2026, a stream opened at each
refresh and never closed saturated the browser, and the pending clicks went off together (8 launches at once).
Safeguards: button greyed out from the click, a single launch at a time per task on the page side and on the server side (409 response).

## Scrolling

Rules set in the "scrolling" block of the style of `public/index.html`: the page behind the panel does not scroll;
no sideways scrolling of the page; on a touch screen, an agent answer does not scroll inside its frame (the page
scrolls); the steps of a finished agent are folded. The page does not reload by itself for 4 s after a scroll
gesture, and keeps the position between two displays.

## Updating the open app

The server writes the page version (`data-v`, date of `public/index.html` and `public/push.js`) and returns it in
`/api/brief`. An app left open reloads by itself when it differs, except during typing, and reopens the panel
and the position you were at. An app opened before 19 Nov 2026 (3 pm) must be closed and reopened once.

## Views

Menu of 6 entries since the 25 Nov 2026 redesign (before: 10 views, with duplicates):
- Today: statistics (To process, Agents, PRs, Android), "To reply", "What is waiting for you", Brief of the day, calendar.
- Tasks (board), Agents, Android (only place of the "Tracked features").
- Code: sub-tabs Projects and Pull requests. Journal: sub-tabs Week and Meetings.
- `GROUPS` in `public/index.html` sets these groupings; the old addresses (`#inbox`, `#digest`, `#prs`, `#week`…)
  still lead to the right place.
- Removed: the "Brief of the day" view (the home card shows everything), the "To reply" view (home card),
  the agent clock and "Recently done" on the home, the table of the week's launches (replaced by
  a per-task table, the detail is in Agents).

- Brief of the day: the `sections` of `data/brief.json`. On the home, card unfolded as long as it is unread (a click
  on a summary shows it in full, with its links), then one line; "read" is kept in the browser
  (`briefDigestRead`, date and time of the brief).
- Android: `android` of `data/brief.json` (verdict, summary, metrics, chart, and optionally `details` =
  `[{title, text, links}]`). The server keeps one line per day and the daily revenue in
  `data/android-history.json` (the brief only gives 8 days); the page shows them over 8, 30 or 90 days.

## Assistant: collectors, reply box, calendar, capture, week

- `jobs.js`: two read-only collectors (no terminal, files, Chrome or sending), launched by the server on
  weekdays and on demand (`POST /api/jobs/<name>/run`). `android` (9 am, 1 pm, 5 pm) writes `data/android-live.json`;
  `inbox` (9 am, 11 am, 2 pm, 4 pm, 6 pm) writes `data/inbox.json`. Hours in `JOBS`. They run on the Claude subscription, like the agents.
  `BRIEF_NO_JOBS=1` turns off the automatic runs.
- "To reply" view: each message has a proposed, editable answer. Slack goes through an agent that is only allowed
  to send; a mail becomes a Gmail draft. Nothing goes out without a click.
- Calendar: "Accept" / "Decline" on an invitation with no answer (main calendar, `calendarLabel`: agent limited to the calendar; other
  calendars: normal agent through Chrome); "Prepare" creates a task and launches the preparation agent.
- Action log: `actionsOf` in `server.js` extracts from a run's log what the agent did (commands,
  files, calendar, tickets, drafts, routines, Chrome), kept in `actions` of the run.
- Quick capture: `POST /api/tasks/quick` creates the task with the typed text, then `classifyTask` (`digest.js`) files it.
- `public/more.js`: code of these views, loaded before the script of `index.html`. Global search (⌘K), "Week" view.

## Subscription usage

No price shown: agents run on the Claude subscription. Each run keeps its `tokens` (sent, received,
cache written, cache read); the page shows sent + received + cache written. Claude Code announces during each run where
the quota stands (5 h window and week): the last state is kept in `data/plan.json` and shown at the bottom of the menu
and in the "Week" view. With no agent running, the server asks again at most every 10 minutes while the page is open
(`probePlan`: one Haiku call without tools, about 2,500 tokens); a click on the block asks again right away.

## Attached files

Photos, videos, PDFs… attach to a task from its panel (button, drag and drop, paste) or with the paperclip
of a reply area. They are kept in `data/files/<task>/` (2 GB per file at most). At each launch, the agent
receives their paths; on a reply, only those added since the last exchange. The names passed on are kept
in `attached` of the run. Routes: `POST /api/tasks/<id>/files` (body = the file, name in `X-Filename`),
`GET` and `DELETE /api/tasks/<id>/files/<name>`.

## Pull requests ("PR" view)

`github.js` reads GitHub with the Mac's `gh` (account already signed in), without a model: a single GraphQL call, kept 3 minutes, rerun when the page is open ("Refresh" button to force it).
- **To review**: open PRs where your review is requested, plus those you already reviewed and where the author has pushed commits since. "Prepare the review" creates a task and launches an agent that reads the PR and prepares your remarks, publishing nothing on GitHub.
- **My PRs**: CI state, expected reviewers, approvals, changes requested, open discussions, "Ready to merge".
Only PRs modified in the last 21 days appear (`RECENT_DAYS`). The menu badge counts the PRs to review.
