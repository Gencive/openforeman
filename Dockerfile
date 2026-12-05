# OpenForeman in a container: to try it on a clean machine (Linux), without installing anything on your own.
# See docs/docker.md. The repository is copied into /app with its git history; everything that belongs to the person
# (~/.openforeman, Claude login) lives in the volume mounted on /home/openforeman.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git gh curl ca-certificates zsh procps \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g @anthropic-ai/claude-code \
 && useradd -m -s /bin/bash openforeman
COPY --chown=openforeman:openforeman . /app
USER openforeman
WORKDIR /app
# BRIEF_ALLOW_PRIVATE: accepts the host machine, which arrives through Docker's private network. docker-compose.yml only
# publishes the port on 127.0.0.1: keep it that way, the page has no password.
ENV BRIEF_HOME=/home/openforeman/.openforeman BRIEF_HOST=0.0.0.0 BRIEF_PORT=8790 BRIEF_RESTART=exit BRIEF_ALLOW_PRIVATE=1
EXPOSE 8790
# No launchd here: the container runs the server, and Docker restarts it after an update (restart: unless-stopped).
CMD ["node", "runner/server.js"]
