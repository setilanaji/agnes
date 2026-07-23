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

## Steps

1. Verify the working tree and CI are clean.
2. Run the pre-flight checks below.
3. Bump, publish, and push the tag.

## Procedure

### 1. Pre-flight

```bash
git status --short          # must be empty
npm run typecheck
npm test                    # 12+ tests, 0 fail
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

### 3. Confirm identity and registry state

```bash
npm whoami                  # must be the package maintainer
npm view agnes-sync version # current published version
```

A 401 means the session expired — run `npm login` yourself. Never let an agent
handle npm credentials.

### 4. Publish

```bash
npm version patch           # commits + tags
npm publish                 # prepublishOnly runs test + build first
git push --follow-tags
```

Use `minor` instead of `patch` when adding an adapter, a command, or a flag.

## Verification

- [ ] `npm view agnes-sync version` reports the new version
- [ ] `npm view agnes-sync repository.url` resolves to the GitHub repo
- [ ] The git tag is pushed and CI is green on it
- [ ] No secrets committed

## Notes

- Publishing is irreversible past 72 hours, and a version number can never be
  reused. Confirm with a human before running `npm publish`.
- `prepublishOnly` is `npm test && npm run build` — a failing test blocks the
  upload. Do not weaken it to build-only.
