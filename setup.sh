#!/bin/bash
# OpenForeman: everything a blank Mac needs, without an administrator password and without Homebrew.
#   curl -fsSL https://raw.githubusercontent.com/Gencive/openforeman/main/setup.sh | bash
#   (or ./setup.sh from a clone)
# It never asks for a password and never uses sudo. Safe to run again: it only adds what is missing.
#   1. git (macOS command line tools: macOS shows its own install window, then run this again)
#   2. OpenForeman code: the clone this script runs from, else ~/Documents/openforeman (BRIEF_DIR to choose)
#   3. Node.js (LTS) in ~/.openforeman-runtime/node, unless a Node 20+ is already there
#   4. Claude Code in ~/.local/bin/claude (official installer), unless a `claude` command already exists
# The last lines are KEY=value pairs for the agent that runs it: BRIEF_DIR, NODE, CLAUDE, CLAUDE_LOGGED_IN, NEXT.
# Exit codes: 0 ready, 3 waiting for the command line tools, 1 error.
set -euo pipefail

REPO="${BRIEF_REPO:-https://github.com/Gencive/openforeman.git}"
# Run from a clone (./setup.sh): use that clone. Piped from curl: BRIEF_DIR, else ~/Documents/openforeman.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
if [ -z "${BRIEF_DIR:-}" ] && [ -n "$HERE" ] && [ -f "$HERE/runner/server.js" ]; then DIR="$HERE"; else DIR="${BRIEF_DIR:-$HOME/Documents/openforeman}"; fi
RT="${BRIEF_RUNTIME:-$HOME/.openforeman-runtime}"
say() { printf '%s\n' "$*" >&2; }
done_() { printf 'BRIEF_DIR=%s\nNODE=%s\nCLAUDE=%s\nCLAUDE_LOGGED_IN=%s\nNEXT=%s\n' "$DIR" "${NODE:-}" "${CLAUDE:-}" "${LOGGED:-unknown}" "$1"; }

[ "$(uname)" = "Darwin" ] || { say "This script is for macOS. Elsewhere: docs/docker.md"; exit 1; }

# ---- 1. git ----
# /usr/bin/git is only a stub until the command line tools are installed: calling it opens the install window.
has_git() { if [ "$(command -v git || true)" != "/usr/bin/git" ] && command -v git >/dev/null; then return 0; fi; xcode-select -p >/dev/null 2>&1; }
if ! has_git; then
  xcode-select --install >/dev/null 2>&1 || true
  say "macOS is installing its command line tools (git): click \"Install\" in the window that opened, wait until it finishes (a few minutes), then run this again."
  done_ "install-command-line-tools"; exit 3
fi

# ---- 2. the code ----
if [ -d "$DIR/.git" ]; then
  if [ -z "$(git -C "$DIR" status --porcelain --untracked-files=no)" ]; then git -C "$DIR" pull -q --ff-only || say "Could not update $DIR (kept as is)."; fi
elif [ -e "$DIR" ]; then
  say "$DIR exists and is not a git clone: set BRIEF_DIR to another folder."; exit 1
else
  mkdir -p "$(dirname "$DIR")"; git clone -q "$REPO" "$DIR"
fi

# ---- 3. Node.js ----
node_ok() { [ -x "$1" ] && [ "$("$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 20 ]; }
NODE=""
for c in "$(command -v node || true)" "$RT/node/bin/node"; do if [ -n "$c" ] && node_ok "$c"; then NODE="$c"; break; fi; done
if [ -z "$NODE" ]; then
  ARCH="$(uname -m)"; [ "$ARCH" = "x86_64" ] && ARCH=x64
  VER="$(curl -fsSL https://nodejs.org/dist/index.json | /usr/bin/python3 -c 'import json,sys; print([x for x in json.load(sys.stdin) if x["lts"]][0]["version"])')"
  NAME="node-$VER-darwin-$ARCH.tar.gz"; TMP="$(mktemp -d)"
  say "Downloading Node.js $VER…"
  curl -fsSL "https://nodejs.org/dist/$VER/$NAME" -o "$TMP/$NAME"
  curl -fsSL "https://nodejs.org/dist/$VER/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
  ( cd "$TMP" && grep " $NAME\$" SHASUMS256.txt | shasum -a 256 -c - >/dev/null ) || { say "Node.js download corrupted, try again."; exit 1; }
  mkdir -p "$RT"; rm -rf "$RT/node.new"; mkdir "$RT/node.new"
  tar -xzf "$TMP/$NAME" -C "$RT/node.new" --strip-components 1
  rm -rf "$RT/node"; mv "$RT/node.new" "$RT/node"; rm -rf "$TMP"
  NODE="$RT/node/bin/node"
fi

# ---- 4. Claude Code ----
CLAUDE=""
for c in "$(command -v claude || true)" "$HOME/.local/bin/claude"; do if [ -n "$c" ] && [ -x "$c" ]; then CLAUDE="$c"; break; fi; done
if [ -z "$CLAUDE" ]; then
  say "Installing Claude Code (official installer, no password)…"
  curl -fsSL https://claude.ai/install.sh | bash >/dev/null
  CLAUDE="$HOME/.local/bin/claude"; [ -x "$CLAUDE" ] || { say "Claude Code did not install."; exit 1; }
fi
ST="$("$CLAUDE" auth status 2>/dev/null || true)" # exits non-zero when signed out
LOGGED="$(printf '%s' "$ST" | "$NODE" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(!!JSON.parse(s).loggedIn))}catch{process.stdout.write("false")}})')"

say "Ready: code in $DIR, Node $("$NODE" -v), Claude Code $("$CLAUDE" --version 2>/dev/null | cut -d' ' -f1)."
if [ "$LOGGED" = "true" ]; then done_ "onboarding"; else done_ "claude-login"; fi
