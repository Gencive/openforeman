# Try OpenForeman in Docker

To see OpenForeman on a blank machine without touching yours. The container is Linux: no launchd service, no Tailscale,
no driven Chrome. The rest works: page, tasks, reflexes, views, actions, backup, update, Claude agents once connected.

```sh
docker compose up -d --build        # builds and starts; page on http://localhost:8791
docker compose logs -f openforeman        # server log
docker compose exec openforeman claude    # first time: /login to connect Claude (link to open in your browser)
```

## Play the onboarding as a new user

```sh
docker compose exec openforeman claude    # in /app, then write: install OpenForeman for me
```

Claude reads `CLAUDE.md`, then runs the `openforeman-onboarding` skill (interview, config, home, views). In the container it
skips the service installation and the phone setup. Reload http://localhost:8791 to see the result; a change to
`config.json` needs `docker compose restart openforeman`.

## Try without connecting Claude

Copy the complete example (reflex + screen + tile + card + button), then restart:

```sh
docker compose exec openforeman sh -c 'cp examples/reflexes/*.js ~/.openforeman/reflexes/ && cp examples/views/*.js ~/.openforeman/views/ && cp examples/actions/*.js ~/.openforeman/actions/'
docker compose restart openforeman
```

## Start from scratch

```sh
docker compose down -v              # also deletes the volume: data, config and the container's Claude login
```

What belongs to the person lives in the `openforeman-home` volume (`/home/openforeman`), the code in `/app`. Rebuilding the image
(`up -d --build`) updates the code without touching the volume.
