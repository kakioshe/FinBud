# PocketNest MVP

The current Worker lives in this directory. The client, server and shared workspaces at the repository root are the original scaffold.

## Reproduce the build and tests

Use Node.js 24 and a POSIX shell from the repository root. No package installation, cloud account or bank connection is needed. This runs in a fresh temporary directory with a local placeholder for the build manifest.

```sh
(
  set -eu
  work=$(mktemp -d)
  cp -R mvp/. "$work/"
  cd "$work"
  mkdir -p .openai
  printf '%s\n' '{"project_id":"local-test-only"}' > .openai/hosting.json
  node stage.mjs
  node check.mjs
)
```

The build combines `icons.mjs`, `live.mjs` and `worker.mjs` into `dist/server/index.js` and copies the schema migration from `drizzle/`. The checks exercise the Worker directly with synthetic fixtures and an in-memory SQLite database. A failed assertion exits with an error. The placeholder build is for local checks only.

## Runtime boundary

The Overview and Transactions screens require authenticated requests. The host must enforce owner-only access, remove client-supplied identity headers and supply a trusted site-scoped identity. Never expose the Worker directly to untrusted callers. The database binding is `DB`. Apply the ordered migrations before serving requests.

Deployment settings, account connections, sync scheduling and stored records are private and managed separately. Keep generated output, hosting manifests, credentials, logs and real transaction data out of Git.

## App assets

The original icon is in `nest.svg`. The committed `icons.mjs` embeds the 180 px touch icon and 192 px and 512 px PNGs, so the build needs no image tools. The Worker serves the standalone web manifest and icon routes. Private pages require an online session. The manifest does not enable offline financial storage.
