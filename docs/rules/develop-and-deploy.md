---
status: active
read-when: Setting up a machine to work on CAST, running it, running its checks, cutting a release, deploying, or running a production procedure.
applies-to: ["package.json", "turbo.json", "docker-compose.yml", "components/*/Dockerfile", "components/web/nginx.conf", "scripts/**", "build-info.json", "CHANGELOG.md", ".githooks/**"]
updated: 2026-12-13
---

# Develop and deploy

Everything needed to build, check and ship CAST from a clone of this repository. Credentials are named here; their values are
in the owner's 1Password. CAST has no hosted CI: checks run on any machine and a deploy runs on the production host.

## A machine of your own

- Node 22 or later (`.nvmrc`), pnpm 11.9.0 through Corepack (`corepack enable`; the version is pinned in `package.json`) and a C++
  toolchain (`better-sqlite3` and `esbuild` build native code). Docker only to try the container stack.
- Clone: `git clone git@github.com:TritonTechnical-BusinessSystems/CAST.git`. Install: `pnpm install --frozen-lockfile`.
  Installing also points git at `.githooks/` (see "The checks").
- The API reads `components/api/.env`: copy `components/api/.env.example` and fill what you need. Integration credentials
  (ConnectWise, aisstream, TrackingMore) are entered in the running app and stored encrypted, never in `.env`.

## Run it

- `pnpm dev` starts the API (port 3001) and the web app (Vite on 5173, proxying `/api` to the API).
- The data lives in SQLite under `components/api/.data/` (git-ignored). A first start creates it.
- Sign-in is Active Directory over LDAPS with a local break-glass account (`docs/architecture/cast-web-app-auth.md`); on a
  machine without the domain, use the break-glass account named in the same file.

## The checks

- `pnpm check` (`node tools/canon/check.mjs`) runs the docs and rules lints, the secret scan, the token lint and the
  version, build-info and changelog checks. It is the same on every machine.
- `pnpm typecheck` and `pnpm build` run through turbo; `pnpm test` runs each package's tests where it has them.
- `pnpm install` sets git to use `.githooks/`: the commit-message hook refuses a commit that changes the product without a
  `Release-note:` line. A documentation-only commit says `Release-note: none`.

## Release and version

`build-info.json` holds the version (`MAJOR.MINOR.PATCH`) and build (`YYMMDD###`). Every landing carries a `Release-note:` line;
the version, build and `CHANGELOG.md` entry are set by `node tools/canon/gateway/number.mjs` and checked by `check-version`,
`check-release-notes` and `check-changelog` in the same folder. `RELEASE_NOTES.md` holds the user-facing story per release.
A release is a tag `vMAJOR.MINOR.PATCH` on `main`.

## Deploy

Production is one VM, `trt-cast-01` (Ubuntu, Docker Compose, app directory `/opt/cast/app`), serving
`https://cast.tritontechnical.com`; the host is described in `host.md` and `docs/architecture/cast-web-app-vm-provisioning.md`.
Deploying changes what Triton staff use: it waits for the owner's yes.

- **From a machine:** connect to the host over Tailscale or the internal network as `tritonadmin` (key-based SSH; never root),
  then:

  ```sh
  ssh tritonadmin@trt-cast-01
  cd /opt/cast/app
  scripts/deploy.sh
  ```

  `scripts/deploy.sh` pulls `main`, builds `api` and `web` one after the other (the VM is small), and starts the stack.
  Run it as `tritonadmin`, never with `sudo`: the deploy key and its `github.com-cast` SSH alias live in that account.
- **From GitHub:** push a tag `vX.Y.Z` (no pre-release suffix) to `main`'s history; `scripts/cast-autoupdate.sh`, run daily by
  `cast-autoupdate.timer`, checks out the latest such tag and redeploys. Install the timer once: copy
  `scripts/systemd/cast-autoupdate.{service,timer}` to `/etc/systemd/system/` and `systemctl enable --now cast-autoupdate.timer`.
- **The two sidecars** (`deploy-agent`, `deploy-monitor`) are not rebuilt by `deploy.sh`:
  `docker compose up -d --build --force-recreate deploy-agent` (or `deploy-monitor`) from `/opt/cast/app`.
- **A rollback** is `git checkout <earlier tag>` in `/opt/cast/app`, then the same build and `docker compose up -d` steps
  as `scripts/cast-autoupdate.sh`.
- **The browser extension** is packed with `scripts/pack-extension.sh` into `components/browser-extension/deploy/cast.crx`; it
  needs the signing key (below), and the same key keeps the extension's ID so self-update keeps working.

## Production procedures

- **Backup and restore:** `sudo bash scripts/backup.sh` (daily through `cast-backup.timer`) tars a consistent database snapshot
  with the encryption key, `.env`, the extension signing key and the certificate account into `/opt/cast/backups`, keeping 14.
  `scripts/restore.sh` reverses it.
- **Certificates:** Let's Encrypt through acme-dns, renewed by `certbot.timer`; first-time setup is in `scripts/setup-tls.sh`
  and `docs/architecture/cast-web-app-deployment.md`.
- **Server access and network changes:** `docs/architecture/cast-web-app-vm-provisioning.md`.

## Credentials, by name

| Name | Used by | Where it is set |
| --- | --- | --- |
| `CAST_JWT_SECRET`, `CAST_SECRET_KEY`, `CAST_BREAKGLASS_PASSWORD` | the API: session signing, encryption of stored integration credentials, local recovery sign-in | `components/api/.env` on the host, from 1Password |
| `CAST_LDAP_BIND_DN`, `CAST_LDAP_BIND_PASSWORD` | the API: Active Directory sign-in | `components/api/.env` on the host |
| `DEPLOY_AGENT_TOKEN`, `DEPLOY_AGENT_READONLY_TOKEN` | the API and the deploy sidecars (the read-only one also the monitor) | `components/api/.env`; the read-only one also `components/deploy-monitor/.env` |
| ConnectWise keys, aisstream key, TrackingMore key | the running app | entered in the app, stored encrypted |
| `cast-deploy-agent-key` | the deploy agent's `git pull` | a GitHub deploy key on this repository; its private half on the host |
| `tritonadmin` SSH key | the owner's machine, to reach the host | the owner's 1Password and `~/.ssh` |
| `cast-ext-signing.pem` | `scripts/pack-extension.sh` | `components/browser-extension/.keys/` on the packing machine; backed up to 1Password and `/opt/cast/keys` |
| acme-dns account (`acmedns.json`) | certificate renewal | `/etc/letsencrypt/` on the host |

## Working away from the usual workspace

Work goes on a branch named `away/<yyyy-mm-dd>-<what>`, committed and pushed to GitHub; it reaches `main` by review and merge.
`main` changes only through that merge or the usual workspace.
