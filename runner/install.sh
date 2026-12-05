#!/bin/zsh
# Installs OpenForeman service (port 8790) on this Mac, started at login. Run once: ./install.sh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
[ "$(uname)" != "Darwin" ] && { echo "install.sh installs a macOS service (launchd). On Linux or in Docker: run \`node runner/server.js\` (see docs/docker.md)."; exit 1; }
# node and claude: PATH first, then where ../setup.sh puts them (no Homebrew, no admin password needed).
NODE="${NODE:-$(command -v node || true)}"; [ -z "$NODE" ] && [ -x "$HOME/.openforeman-runtime/node/bin/node" ] && NODE="$HOME/.openforeman-runtime/node/bin/node"; [ -z "$NODE" ] && [ -x "$HOME/.brief-runtime/node/bin/node" ] && NODE="$HOME/.brief-runtime/node/bin/node"
CLAUDE="${CLAUDE:-$(whence -p claude || true)}"; [ -z "$CLAUDE" ] && [ -x "$HOME/.local/bin/claude" ] && CLAUDE="$HOME/.local/bin/claude"
[ -z "$NODE" ] && { echo "node not found: run ../setup.sh"; exit 1; }
[ -z "$CLAUDE" ] && { echo "claude (Claude Code) not found: run ../setup.sh"; exit 1; }
LABEL="${BRIEF_LABEL:-local.openforeman}"; [ -z "${BRIEF_LABEL:-}" ] && grep -qs "$DIR/server.js" "$HOME/Library/LaunchAgents/local.brief.plist" && LABEL="local.brief"  # install made before the rename
 BH="${BRIEF_HOME:-$HOME/.openforeman}"; [ -z "${BRIEF_HOME:-}" ] && [ ! -d "$BH" ] && [ -d "$HOME/.brief" ] && BH="$HOME/.brief"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
# A service with the same name that runs another folder (another OpenForeman) is never overwritten.
if [ -f "$PLIST" ] && ! grep -q "$DIR/server.js" "$PLIST"; then echo "The service $LABEL already exists and points elsewhere. Run again with another name: BRIEF_LABEL=local.openforeman-2 ./install.sh"; exit 1; fi
mkdir -p "$BH/data"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>Label</key><string>$LABEL</string>
 <key>ProgramArguments</key><array><string>$NODE</string><string>$DIR/server.js</string></array>
 <key>WorkingDirectory</key><string>$DIR</string>
 <key>EnvironmentVariables</key><dict>
  <key>CLAUDE_BIN</key><string>$CLAUDE</string>
  <key>PATH</key><string>$(dirname "$CLAUDE"):$(dirname "$NODE"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
  <key>HOME</key><string>$HOME</string>
  <key>BRIEF_HOME</key><string>$BH</string>
  <key>BRIEF_LABEL</key><string>$LABEL</string>
 </dict>
 <key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
 <key>StandardOutPath</key><string>$BH/data/server.log</string><key>StandardErrorPath</key><string>$BH/data/server.log</string>
</dict></plist>
PL

# Local sentence-vector tool for the "Request" bar (search.js); without it, search stays keyword-only.
( cd "$(dirname "$0")/tools" && swiftc -O embed.swift -o embed ) || echo "embed not compiled: keyword search only"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
# HTTPS address inside the Tailscale network: needed to install the app on the phone's home screen.
PORT="$("$NODE" -e "process.stdout.write(String(require('$DIR/config').cfg.port))" 2>/dev/null || echo 8790)"
TS="$(command -v tailscale || echo /Applications/Tailscale.app/Contents/MacOS/Tailscale)"
if [ ! -x "$TS" ] || [ -n "$BRIEF_NO_TAILSCALE" ]; then echo "OpenForeman is running: http://localhost:$PORT (without Tailscale: no access from the phone)"; exit 0; fi
"$TS" serve --bg --https=8443 http://127.0.0.1:$PORT >/dev/null 2>&1 || echo "Tailscale serve not configured: the app will not be installable on the phone"
HTTPS_URL="https://$("$TS" status --json 2>/dev/null | /usr/bin/python3 -c 'import json,sys;print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))' 2>/dev/null):8443"
echo "App to install on the phone (Tailscale on): $HTTPS_URL"
echo "OpenForeman is running: http://localhost:$PORT  ·  via Tailscale: http://$(tailscale status --json 2>/dev/null | /usr/bin/python3 -c 'import json,sys;print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))' 2>/dev/null || hostname):$PORT"
