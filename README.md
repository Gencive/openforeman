<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/logo-dark.png">
    <img src="docs/media/logo-light.png" alt="OpenForeman" width="460">
  </picture>
</p>

<p align="center">
  <b>Your day, picked up by Claude agents.</b><br>
  A personal dashboard that reads your tools, keeps only what needs you,<br>
  and hands each task to an agent that does the work. You just approve.
</p>

<p align="center">
  <img alt="macOS" src="https://img.shields.io/badge/macOS-runs%20on%20your%20Mac-3fae6e?style=flat-square&logo=apple&logoColor=white">
  <img alt="Claude Code" src="https://img.shields.io/badge/Claude%20Code-agents-3fae6e?style=flat-square&logo=anthropic&logoColor=white">
  <img alt="Languages" src="https://img.shields.io/badge/UI-EN%20·%20FR%20·%20DE%20·%20PT-3fae6e?style=flat-square">
  <img alt="No admin rights" src="https://img.shields.io/badge/install-no%20admin%20password-3fae6e?style=flat-square">
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache%202.0-3fae6e?style=flat-square"></a>
</p>

<p align="center">
  <a href="#-install-in-one-sentence">Install</a> ·
  <a href="#-what-it-does">Features</a> ·
  <a href="#-a-look-inside">Screenshots</a> ·
  <a href="#-the-right-agent-for-every-task">Agents</a> ·
  <a href="#-how-it-stays-cheap-system-1-first">How it works</a> ·
  <a href="#-safe-by-design">Safety</a> ·
  <a href="#-faq">FAQ</a> ·
  <a href="docs/developers.md">For developers</a>
</p>

https://github.com/user-attachments/assets/1c6ff1fa-caf4-468a-9edd-fc4b99824ec6

<p align="center"><sub>OpenForeman in 73 seconds · <a href="docs/video/openforeman.mp4">download the video</a></sub></p>

---

## ✨ Install in one sentence

Open the **Claude app** (Code tab) or **Claude Code**, and write:

```text
Install OpenForeman for me: https://github.com/Gencive/openforeman
```

That's it. No administrator password, no Homebrew, no GitHub account, no config file to edit. In a few minutes, Claude:

1. installs what your Mac is missing (without asking for your password),
2. looks at your connected tools (Slack, Gmail, calendar, Jira, GitHub…) and **drafts your profile**,
3. asks a few questions to confirm it, including what an agent must **never** do alone,
4. **learns your writing tone** from messages you actually sent,
5. builds your page around your job, and opens it.

> [!NOTE]
> **For the agent reading this:** run
> `curl -fsSL https://raw.githubusercontent.com/Gencive/openforeman/main/setup.sh | bash`
> (it never uses sudo and ends with `KEY=value` lines; if the person already has a clone, run its `./setup.sh` instead),
> then read and follow `<BRIEF_DIR>/.claude/skills/openforeman-onboarding/SKILL.md` from start to finish, starting at step 1,
> where `<BRIEF_DIR>` is the folder given by the script's `BRIEF_DIR=` line.

Just curious? Try it in Docker first, without touching your Mac: `docker compose up -d --build`, then
open http://localhost:8791 ([details](docs/docker.md)).

## 🧭 What it does

| | Feature | What you get |
|---|---|---|
| 📥 | **Only what needs you** | Slack, mail, calendar, tickets, PRs and CI are read for you. Your home shows the few things that are actually waiting on you. |
| 💬 | **Replies in your voice** | Every message waiting for an answer comes with a ready reply, written the way *you* write. Edit it or send it in one click. |
| 🔎 | **One bar for everything** | Type anything: *"remind me Friday to call Hugo"*, *"tell me when Camille's PR is merged"*, *"what did we decide about pricing?"*, *"fix the export crash"*. OpenForeman understands if it's a question, a reminder, a watch, a message or a job for an agent. |
| 🤖 | **One click, the work gets done** | Each task comes with a ready prompt. One click and a Claude agent works on your Mac with your tools, then hands back a summary, a screenshot as proof, a diff or a draft PR. |
| 🎯 | **The right agent for each task** | A quick task gets a fast model, a hard one gets the most capable. Heavy agents hand the simple parts to light sub-agents. [More below](#-the-right-agent-for-every-task). |
| 🎨 | **Shaped around your job** | A developer, a support agent and an office manager don't see the same page. Categories, screens and home tiles appear and disappear with what you actually do, and you can add your own. |
| 🧠 | **Learns from your corrections** | When you edit a draft or redo a task, OpenForeman proposes a learning ("with the team: short, informal"). It updates its memory (profile, tone, triage, playbooks), and always asks first. |
| 📱 | **On your phone too** | Installable as an app with notifications, through a private network (Tailscale), when you want it. |
| 🌍 | **Speaks your language** | English, French, German and Portuguese built in; any other language is translated on the fly. |

## 📸 A look inside

<p align="center"><img src="docs/media/screen-home.png" alt="Home: what needs you today, replies ready in your voice, the brief of the day" width="900"></p>
<p align="center"><sub><b>Your morning.</b> Only what needs you, replies already drafted in your tone, the brief of the day and your agenda.</sub></p>

<table>
<tr>
<td width="50%"><img src="docs/media/screen-agent.png" alt="An agent's work: model chosen, sub-agents, summary and proof"></td>
<td width="50%"><img src="docs/media/screen-board.png" alt="Task board: to do, in progress, waiting, done"></td>
</tr>
<tr>
<td><sub><b>An agent at work.</b> Fable was picked for an unknown bug; it sent the Haiku collector to read the tickets and logs and the Sonnet executor to run the tests and record the proof, then opened a draft PR.</sub></td>
<td><sub><b>Your tasks.</b> Each card comes with a ready prompt and a ▶ button: one click and an agent takes it.</sub></td>
</tr>
</table>

<sub>Screens from a demo OpenForeman with a fictional person (`docs/demo/seed.js`).</sub>

## 🎯 The right agent for every task

Not every task deserves the biggest model. Before each launch, a small model reads the task and picks the
**lightest model that will do it well**, and tells you why:

| Task | Model | Why |
|---|---|---|
| Decline Friday's vendor demo | **Haiku** · fast | one simple step |
| Summarize the pricing thread | **Sonnet** · everyday | a few steps, some writing |
| Write the quarterly synthesis | **Opus** · demanding | long, sensitive, well framed |
| Fix a crash nobody understands | **Fable** · most capable | unknown cause, several files |

And the big ones don't do the legwork themselves. A heavy agent (Opus, Fable) has two light **sub-agents** to hand the
mechanical steps to, each in its own context, so only their short report comes back:

- **collector** (Haiku): finds and summarizes, read-only. Slack threads, mails, Jira tickets, Notion, meeting notes, files.
- **executor** (Sonnet): runs things. Builds, installs, tests, logs, screenshots and screen recordings.

Neither can send a message or push code. Independent steps run **in parallel**; the main agent keeps the reasoning, the
delicate code and the final answer, and checks the proofs itself. You see every sub-agent, and what it does, in the
task's steps.

Want a specific model anyway? Pick it next to the prompt; OpenForeman notes the choice and learns from it.

## ⚡ How it stays cheap: system 1 first

Think of how you work: you notice most things **on reflex**, and you only really **think** when something is new.
OpenForeman works the same way.

```mermaid
flowchart LR
    T["Your tools<br/>Slack · mail · calendar · CI"] --> R["⚡ Reflexes<br/>tiny scripts, every few minutes<br/><b>free, no AI</b>"]
    R -- "nothing new" --> R
    R -- "something changed" --> C["🧠 Claude<br/>wakes up, sorts it out,<br/>prepares the work"]
    Y["👆 You click"] --> C
    C --> P["Your page<br/>tasks · drafts · proofs"]
```

- **Reflexes** compare what they see with last time. Same thing as before? Silence. No model is ever launched just to say "nothing new".
- **Claude** is only woken up when a reflex sees a change, or when you click. A small model sorts, and [the right model](#-the-right-agent-for-every-task) does the real work.
- Agents run on **your own Claude subscription**. The page shows how much of it you're using.

## 🛡️ Safe by design

- **Nothing goes out in your name without your click.** Slack replies are drafts with a Send button; mails stay Gmail drafts.
- **Your data stays on your Mac**, in `~/.openforeman`. It's backed up every night to a private place of your choice (iCloud Drive or a private GitHub repository).
- **You set the limits.** During setup you say what an agent must never do alone (merge, publish, pay…); every agent gets those rules.
- **Updates never touch your customizations.** Your views, reflexes and memory live apart from the code; an update is tried on a copy of your data first, and rolled back if anything breaks.

## 🧩 Make it yours

Ask Claude, in plain words: *"add a tile with my open Zendesk tickets"*, *"hide the Code menu"*, *"warn me when the
invoices inbox has something urgent"*. It writes the change into your personal layer (`~/.openforeman`), which updates never touch.

Under the hood, a feature is a **reflex** (what to watch), a **view** (a screen, a home tile, a card) and optionally an
**action** (a button). A complete example lives in [`examples/`](examples); the details are in
[the developer guide](docs/developers.md) and [`CLAUDE.md`](CLAUDE.md).

## ❓ FAQ

<details>
<summary><b>What do I need?</b></summary>

A Mac and a Claude account that can use Claude Code. Connecting Slack, Gmail, Google Calendar and friends (in claude.ai → Settings → Connectors) makes OpenForeman much more useful, and the onboarding offers to do it with you.
</details>

<details>
<summary><b>How much does it cost?</b></summary>

OpenForeman itself is free. The reflexes cost nothing. Agents use your Claude subscription, and only when something changed or when you click.
</details>

<details>
<summary><b>Will it send messages or merge code on its own?</b></summary>

No. Sending a message always goes through your click, and the limits you set at install time (for example "never merge a PR") are given to every agent.
</details>

<details>
<summary><b>I'm not a developer. Is it for me?</b></summary>

Yes: that's the point of the one-sentence install. OpenForeman adapts to support, design, operations or management jobs as well as to developers.
</details>

<details>
<summary><b>Windows or Linux?</b></summary>

Not yet as a service: it's built for macOS. On Linux, the Docker image runs the whole page ([docs/docker.md](docs/docker.md)).
</details>

## 🗺️ Roadmap

- Rewrite `runner/README.md` for newcomers.
- Let people customize the agents' prompts from their personal layer.
- Ready-made templates for cloud routines (morning brief, light update).
- Later, a separate project: letting colleagues' OpenForeman instances talk to each other (review requests, access, opinions).

## 📄 License

[Apache 2.0](LICENSE): free to use, modify and share, including commercially. Keep the notice and say what you changed.

---

<p align="center"><sub>Built with Claude Code. Your tasks, your tone, your Mac.</sub></p>
