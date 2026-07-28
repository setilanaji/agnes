# Roadmap

A sequenced, **small-phase** plan. Each phase is small enough to ship and verify
on its own. Order matters — later phases assume earlier ones landed.

> When a phase ships, move it under `## Done` at the bottom. Keep this document
> a living plan, not an archive.

Current published version: **0.3.1** on npm as `agnes-sync`.

---

## Now (next up)

### Phase 5 — Linting and static analysis
**Status:** not started.
**Why:** there is no linter or formatter in the repo today — style is maintained
by hand and by review. This is fine at one contributor and stops being fine at
three.
**Scope:** <TBD: pick one — Biome (single tool, fast, zero-config-ish) or
ESLint + Prettier (conventional, more moving parts). Add to the CI job.>

**Done when:** `npm run lint` (or equivalent) is in CI and a style/bug class
that today only shows up in review is caught automatically.

---

## Then

*(empty — pull from Future when sequencing the next foundation phase)*

---

## Future (incoming)

Reserved for feature work added after the foundation phases land. Add new
entries here as small phases (one shippable change each).

Candidates, unsequenced:

- Additional vendor adapters as the ecosystem grows (Windsurf, Zed, Continue, …).
- `agnes doctor` — diagnose a project whose vendor trees drifted from core.
- Round-trip fidelity tests for `agnes import`.
- Real Windows clone smoke for `init` / `method: copy` (Phase 1 left this as
  unit-tested only via `defaultMethod("win32")`).
- <TBD: what does 1.0 mean for agnes? Locked adapter registry shape? Stable
  `agnes.yaml` schema? A commitment not to break `agents/` layout? Name the bar.>

> When adding a new phase, use this template:
>
> ### Phase N — Title
> **Why:** driver in one sentence.
> **Scope:** bullet points, small enough to ship as one PR.
> **Done when:** observable success criterion.

---

## Operating principles for this roadmap

- **One phase at a time.** Do not parallelize across categories without an
  explicit reason.
- **Each phase ships.** A phase is not done until it is published to npm and
  verified against a real project — not merely merged.
- **The solo developer wins.** When a phase introduces a tradeoff, refer back to
  [mission.md](mission.md). Ergonomics for the person running agnes by hand beat
  every other persona.
- **Never clobber user data.** Any phase that adds a write path must also add
  its preview and its refusal case.
- **Update this file when a phase ships.** Move it under `## Done`.

---

## Done

### Phase 4 — Automated release
**Shipped:** [`.github/workflows/publish.yml`](../.github/workflows/publish.yml);
release procedure in [`agents/skills/release-check/`](../agents/skills/release-check/).
**What landed:**
- Tag-triggered Publish workflow (`v*`) with typecheck, test, build, pack
  dry-run, and `npm publish --access public` (no `--provenance` while the
  GitHub repo is private — npm rejects private-source provenance).
- Tag ↔ `package.json` version gate (mismatched tags fail before upload).
- npm trusted publishing via OIDC (`id-token: write`); no laptop `npm login`
  for the happy path. Optional `NPM_TOKEN` fallback documented in the workflow
  comments and release-check skill.
- README + release-check skill updated for the tag-driven flow.

**Maintainer one-time step (outside the repo):** configure Trusted Publisher on
npm for `ketok-id` / `agnes` / workflow `publish.yml`.

**Verified:** Trusted Publisher accepted OIDC (Sigstore statement was signed);
first tag run (`v0.3.2`) failed only on provenance+private-repo. Fix: drop
`--provenance` and re-tag.

### Phase 3 — Adapter conformance tests
**Shipped:** commit `b652845`; tests in
[`test/adapter-conformance.test.ts`](../test/adapter-conformance.test.ts).
**What landed:**
- Frozen skill-adapter contract table covering every `AGENTS` entry (project /
  global skill paths, `shellFile`, `readsAgentsMd`) — registry drift fails CI.
- Frozen MCP target paths and shapes (`mcpServers` JSON, VS Code `servers`,
  TOML marker blocks) for all five default MCP targets.
- Integration: `runSync` with every adapter projects a probe skill into each
  unique `projectSkills` path; shells get agnes markers; `syncMcp` writes the
  expected document shapes.

**Out of scope (intentional):** scraping live vendor docs. The contract freezes
*agnes's* projection; when a vendor actually moves, update the table and the
registry together.

**Verified:** full suite **78** tests / 0 fail (was 63 before this phase).

### Phase 2 — Deepen `agnes validate`
**Shipped:** merged to `main` as [PR #4](https://github.com/ketok-id/agnes/pull/4)
(commit `292fbf0`), released in **0.3.0**. Spec:
[specs/2026-07-28-deepen-validate/](2026-07-28-deepen-validate/).
**What landed:**
- Spec-normative frontmatter checks: `compatibility` ≤500 chars, string-typed
  `metadata` / `license` / `allowed-tools`, warning on top-level keys outside
  the six spec fields.
- `body-long` measured in lines (spec: under 500), not a character proxy.
- Case-sensitive `SKILL.md` discovery — wrong-case manifests report instead of
  silently skipping on APFS.
- Body reference checks (missing targets, nesting deeper than one level).
- Machine-readable `agnes validate --json`; warnings escalatable with `--strict`.

**Verified:** 63 tests pass locally and in CI on Node 20/22; a malformed skill
that previously passed `validate` now fails with the expected issue codes.

### Phase 1 — Harden `init` against destroying user config
**Shipped:** merged to `main` as [PR #3](https://github.com/ketok-id/agnes/pull/3)
(commit `a5c11df`), released in **0.3.0**.
**What landed:**
- `agnes init --dry-run`, matching `sync`'s flag and output shape.
- Windows default: `method: copy` via `defaultMethod("win32")` (relative
  symlinks break on clones without developer mode).
- `.gitignore` append uses exactly one blank-line separator; idempotent.
- Init "Done" summary column alignment.

**Verified:** dry run against a dirty project (pre-existing `.gitignore`,
non-empty `.claude/skills`) leaves the tree byte-for-byte unchanged; subsequent
real `init` refuses that skills tree rather than clobbering it
(`test/init-dryrun.test.ts`).

**Outstanding (carried to Future):** real Windows clone smoke — still unit-tested
only, not exercised on a Windows machine.

### Phase 0 — Dogfood agnes on itself
**Shipped:** merged to `main` as [PR #1](https://github.com/ketok-id/agnes/pull/1)
(commit `ba5e00b`). The specs foundation followed in
[PR #2](https://github.com/ketok-id/agnes/pull/2) (commit `c9d1dc7`), which
created this document.
**What landed:**
- `agnes init` run on the agnes repo; real `AGENTS.md` content, not placeholders.
- `agents/skills/release-check/` — the npm release procedure as a portable skill.
- Fixed the placeholder `github.com/example/agnes` URL in generated `AGENTS.md`.
- README CI / npm / license badges.

**Verified:** `agnes sync` on this repo reports all six configured adapters wired
from core (`.agents`, `.claude`, `.cursor`, `.grok` skill trees are symlinks to
`agents/skills`), and re-running it is a no-op.

**Papercut surfaced by dogfooding:** `CLAUDE.md` is a generated shell, so project
guidance has to live in `AGENTS.md` — anything written directly into `CLAUDE.md`
outside the `agnes:shell` markers survives a normal `sync` but is destroyed by
`sync --force`. Worth a louder warning in the generated shell text.

### Patch — repo home `ketok-id/agnes` (0.3.1)
**Shipped:** commit `ebea0e7` + version `8e771ef`, published as **0.3.1**.
**What landed:** package `homepage` / `repository` / `bugs`, README CI badge,
`AGENTS.md` and default shell template, and historical spec links all point at
https://github.com/ketok-id/agnes. `0.3.0` remains on npm with the old URLs
(immutable); install latest for correct metadata.
