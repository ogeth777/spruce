# YOLKA 🎄 — a Fly.io Sprites agent for Hackmas 2026

A personal agent that lives on a **Sprite**, wakes up on request, and builds a
digest of a GitHub repository through a **Sprites connector**.

The core Hackmas idea: **the key to an external service never enters the
Sprite.** The credential stays in the Fly.io organization, and the agent calls
the gateway instead:

```
http://sprite.internal/v1/gateway/<provider>/<connection_id>/<path-to-api>
```

There is no `Authorization` header in the request — the gateway injects the
token itself.

Repository: <https://github.com/ogeth777/yolka>

The name **YOLKA** (pronounced *YOL-ka*) is the Russian word for a fir
tree, transliterated into Latin letters — a small Christmas tree that
lives on a Sprite.

## Live deployment

- **Sprite agent (the Hackmas entry):** https://yolka-casik.sprites.app/ —
  public, running on the Sprite `yolka` in the `oliverceo` organization.
- **Fly Machines mirror:** https://yolka.fly.dev/
- **Connector:** a GitHub connection (`ogeth777`, scopes `repo` + `read:org`)
  granted to Sprites with the `yolka` name prefix. The default watched
  repository is this Hackmas repository itself (`ogeth777/yolka`); the
  portfolio briefing also covers the owner's other repositories such as
  `ogeth777/DOMACATCHER`. Verified live on 2026-12-29 through the Sprites
  gateway — no API key exists on the Sprite.

## What the agent does

- `GET /` — the (deliberately garish) New Year control page
- `GET /health` — is the process alive
- `GET /api/status` — is the connector configured, and which repo is watched
- `POST /api/digest` — build a digest (open issues, pull requests, latest
  commits) with **triage flags** (drafts, stacked PRs, deployment/security-
  sensitive changes) and a **"What's new" diff** against the previous run
  stored on the Sprite's disk; writes the Markdown to `DIGEST_PATH`
- `POST /api/portfolio` — a briefing across all of the owner's repositories:
  open PRs/issues and the latest commit per repo
- `GET /api/portfolio` — the last portfolio briefing from disk
- `POST /api/digest/preview` — build a digest on the fly for any owner/repo
  without touching the file
- `GET /api/digest` — return the last built digest from disk

CLI equivalent, for Sprite schedules and cron:

```bash
node src/cli.js digest
```

## Stack

- Node.js ≥ 20, **zero dependencies** — standard library only, so there is no
  `npm install` step and the Docker image builds in seconds.
- The `Dockerfile` listens on `0.0.0.0:$PORT` (default 8080) — required by
  both Fly Machines and Sprites.

## Quick start

### Option A — Fly.io dashboard, "Launch from GitHub" (Machines)

1. Open your organization **`oliverceo`** in the Fly.io dashboard →
   **Launch** → **Launch from GitHub**.
2. Refresh the repository list and pick **`ogeth777/yolka`**.
3. Fly picks up `Dockerfile` (and `fly.toml`, app name `yolka-agent`) and
   creates the app in the `oliverceo` organization. If the app name is taken,
   change it in `fly.toml`.
4. Set the environment variables in the dashboard
   (`CONNECTOR_PROVIDER`, `CONNECTOR_ID`, `GITHUB_OWNER`, `GITHUB_REPO`) —
   secrets go through `fly secrets set`, never into `fly.toml` or the code.

> Free plan: at most 3 Machines, and a machine stops after ~5 minutes idle —
> perfectly fine for an on-demand agent.

### Option B — on a Sprite (the Hackmas path)

Hackmas requires: an agent on a Sprite + at least one Sprites connector.

```bash
export PATH="$HOME/.fly/bin:$PATH"
fly auth login

# 1. Create a Sprite and use it
fly sprites create yolka
fly sprites use yolka

# 2. Copy the code into the Sprite
git clone https://github.com/ogeth777/yolka.git /home/sprite/yolka

# 3. Run it as an HTTP service inside the Sprite (CONNECTOR_ID comes from
#    the dashboard connection — see "Connector setup" below)
cd /home/sprite/yolka
sprite-env services create yolka --restart always --http-port 8080 \
  --dir /home/sprite/yolka \
  --env PORT=8080 --env CONNECTOR_PROVIDER=github \
  --env CONNECTOR_ID=<connection-id> \
  --env GITHUB_OWNER=ogeth777 --env GITHUB_REPO=yolka \
  --env DIGEST_PATH=/home/sprite/yolka/digest.md \
  -- node src/server.js

# 4. Make the Sprite URL public (so judges/demo viewers can open it)
fly sprites config update yolka --org oliverceo --url-auth public
```

### Connector setup (required for both options)

1. In the Fly.io dashboard open your organization → **Connectors** →
   **Add connection** → pick a provider (e.g. **GitHub**, sign-in via OAuth).
2. Copy the **connection ID** from the connection's API-usage snippet in
   the dashboard (an opaque identifier — the credential itself stays in Fly).
3. Grant the Sprite access to that connection (deny-by-default: without a
   grant the gateway returns 401/403).
4. Configure the agent environment:

```
CONNECTOR_PROVIDER=github
CONNECTOR_ID=conn_xxxxxxxxxxxx
GITHUB_OWNER=ogeth777
GITHUB_REPO=yolka
DIGEST_PATH=/home/sprite/yolka/digest.md
```

A template lives in `.env.example`. Put secrets via `fly secrets set` —
never in `fly.toml`, never in the code.

## Local check

```bash
node src/server.js            # http://127.0.0.1:8080
curl localhost:8080/health    # {"ok": true, ...}
curl localhost:8080/api/status
```

Without `CONNECTOR_ID` the digest honestly returns "Connector is not
configured" — expected: the gateway will not let an ungranted Sprite through.

## Project structure

```
src/
  connector.js   # Sprites gateway calls (Sprites 2 and 1, no Authorization header)
  github.js      # repository digest via the GitHub REST API
  cli.js         # node src/cli.js digest — for cron/automation on a Sprite
  server.js      # HTTP: /, /health, /api/status, /api/digest (+preview), /api/portfolio
Dockerfile
fly.toml         # Fly Machines variant (organization oliverceo)
.env.example
```

## Demo for the Hackmas submission

1. Bring the agent up (Sprite or Machines).
2. Open `/` and show the Status panel: the connector is configured and the
   default watched repository is this Hackmas repo itself (`ogeth777/yolka`)
   — the agent digesting its own codebase through the gateway.
3. Click "🎁 Build" twice: the first run stores a digest in the Sprite's
   memory, the second shows the **What's new** diff and fresh-commit triage.
4. Click "📚 Portfolio briefing" to show the agent watching the owner's
   other repositories (e.g. `DOMACATCHER` with its open PRs). For triage
   flags on a busy repo, type `DOMACATCHER` in the repo field and click
   Preview (drafts, stacked PRs, deployment-sensitive changes get flagged).
5. Record a short screencast/screenshots and attach them to the submission
   together with a link to this repository.

Hackmas 2026 deadline: midnight PST, January 1, 2027. Prizes: $2500 / $1500 /
$1000 plus partner nominations.

## License

MIT — see `LICENSE`.
