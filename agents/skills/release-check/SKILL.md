---
name: release-check
description: >-
  Pre-flight checks and the release procedure for publishing agnes-sync to npm.
  Use when cutting a release, publishing a new version, bumping the version,
  or verifying the package is safe to ship.
---

# Release Check

## When to use

Before publishing `agnes-sync` to npm — a version bump, a patch release, or any
time you need to confirm the package is in a shippable state.

## How publishing works

Releases are **tag-driven**. Pushing a `v*` tag runs
[`.github/workflows/publish.yml`](../../../.github/workflows/publish.yml), which
typechecks, tests, builds, and runs `npm publish` via **npm trusted publishing**
(OIDC). No maintainer laptop npm session is required for the upload.

> **Provenance:** `npm publish --provenance` only works when the GitHub repo is
> **public**. This project is private, so the workflow omits provenance. OIDC
> still authenticates the publisher. Re-enable `--provenance` if the repo is
> made public.

One-time setup (maintainer, on [npmjs.com](https://www.npmjs.com/package/agnes-sync)):

1. Package → **Settings** → **Trusted Publisher**
2. Provider: **GitHub Actions**
3. Organization/user: `ketok-id`
4. Repository: `agnes`
5. Workflow filename: `publish.yml`
6. Environment: leave empty (unless you add a GitHub Environment later)

Trusted publishing needs npm ≥ 11.5.1 in CI (the workflow installs current npm).

## Steps

1. Verify the working tree and CI are clean.
2. Run the pre-flight checks below.
3. Bump version, push the tag, watch the Publish workflow.

## Procedure

### 1. Pre-flight

```bash
git status --short          # must be empty
npm run typecheck
npm test                    # full suite, 0 fail
npm run build
```

Confirm CI is green on `main`:

```bash
gh run list --limit 1
```

### 2. Inspect what will actually ship

```bash
npm pack --dry-run
```

Check that the tarball contains `dist/`, `src/`, `README.md`, `LICENSE` — and
nothing else. `src/` must be present or the shipped source maps will not resolve.

### 3. Confirm registry state

```bash
npm view agnes-sync version # current published version
```

### 4. Cut the release

```bash
npm version patch           # or minor / major — commits + tags vX.Y.Z
git push origin main --follow-tags
```

Use `minor` when adding an adapter, a command, or a flag; `patch` for fixes and
metadata.

The tag **must** match `package.json` (`v0.3.2` ↔ `"version": "0.3.2"`). The
workflow fails the job if they diverge — so do not hand-edit the version without
retagging, and do not push a tag that does not match.

Watch the run:

```bash
gh run watch                # or: gh run list --workflow=publish.yml
npm view agnes-sync version # after success
```

### Optional: local publish (break-glass)

Only if the Publish workflow is unavailable. Prefer fixing CI.

```bash
npm whoami                  # must be the package maintainer
npm publish                 # prepublishOnly runs test + build first
```

A 401 means the session expired — run `npm login` yourself. Never let an agent
handle npm credentials.

## Verification

- [ ] Publish workflow is green on the `v*` tag
- [ ] `npm view agnes-sync version` reports the new version
- [ ] `npm view agnes-sync repository.url` resolves to `ketok-id/agnes`
- [ ] The git tag is on GitHub
- [ ] No secrets committed

## Notes

- Publishing is irreversible past 72 hours, and a version number can never be
  reused. Confirm with a human before cutting a tag.
- `prepublishOnly` is `npm test && npm run build` — a failing test blocks the
  upload. The workflow also runs typecheck/test/build before publish. Do not
  weaken either gate to build-only.
- Do not set `NODE_AUTH_TOKEN` in the trusted-publishing job — a classic token
  can override OIDC and break the trusted publisher path.
- Fallback: if trusted publishing is not configured yet, add a repo secret
  `NPM_TOKEN` (Automation granular token with publish) and set
  `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}` on the publish step in
  `publish.yml` (see commented block in that file).
