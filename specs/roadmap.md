# Roadmap

A sequenced, **small-phase** plan. Each phase is small enough to ship and verify
on its own. Order matters — later phases assume earlier ones landed.

> When a phase ships, move it under `## Done` at the bottom. Keep this document
> a living plan, not an archive.

Current published version: **0.2.2** on npm as `agnes-sync`.

---

## Now (in flight)

### Phase 0 — Dogfood agnes on itself
**Status:** in flight on branch `dogfood-agnes-init`, [PR #1](https://github.com/setilanaji/agnes/pull/1), CI green.
**Why:** the tool that manages agent config did not manage its own. Dogfooding is
both a credibility signal and the fastest way to surface papercuts.
**Scope:**
- `agnes init` on the agnes repo; real `AGENTS.md` content, not placeholders.
- `agents/skills/release-check/` — the npm release procedure as a portable skill.
- Fix the placeholder `github.com/example/agnes` URL in generated `AGENTS.md`.
- README CI / npm / license badges.

**Done when:** PR #1 is merged and `agnes status` on this repo reports all
adapters wired from core.

### Phase 1 — Harden `init` against destroying user config
**Status:** not started. Directly serves the mission's top constraint.
**Why:** `init` writes ~10 files and 4 symlinks into directories the user may
already own, with no preview. It is the most destructive command and the least
guarded — `sync` has `--dry-run` and `init` does not.
**Scope:**
- `agnes init --dry-run`, matching `sync`'s existing flag and output shape.
- Windows: relative symlinks break on clones without developer mode. Detect
  platform and default to `method: copy`, or fail loudly with the fix.
- Fix the `.gitignore` edit leaving a double blank line.
- Fix misaligned columns in the `init` "Done" summary.

**Done when:** `agnes init --dry-run` on a dirty project prints every write it
would make and touches nothing; a Windows clone of a synced repo has working
vendor paths.

**Release note:** items 1 and 2 are user-facing behavior changes → **0.3.0**,
a minor bump, not a patch.

---

## Next (make the portability promise enforceable)

### Phase 2 — Deepen `agnes validate`
**Status:** spec written, implementation not started. Branch `deepen-validate`,
cut from `main`. Spec lives in `specs/2026-07-28-deepen-validate/`.
**Why:** `validate` currently checks three things — name, description, directory
match ([src/commands/validate.ts](../src/commands/validate.ts)). That is thin
against what agentskills.io specifies, and `validate` is the command that turns
portability from a claim into something CI can enforce.
**Scope:**
- Enforce the frontmatter constraints agentskills.io states normatively and
  agnes ignores today: `compatibility` ≤500 chars, `metadata` string-map typing,
  `allowed-tools` and `license` typing, and a warning on top-level keys outside
  the spec's six fields.
- Fix `body-long`, which measures characters (`500 * 80`) as a proxy for the
  spec's "under 500 lines". A 600-line body is 5,289 characters and warns
  nothing today — the proxy is ~8× too permissive.
- Fix case-sensitive manifest discovery. `discoverSkills` probes
  `existsSync("SKILL.md")`, which matches `skill.md` on APFS: such a skill
  validates clean on macOS and is invisible on Linux, while `sync` projects it
  on both. Report it instead of silently skipping.
- Warn on body file references that do not resolve, or that nest more than one
  level deep.
- Machine-readable output (`--json`) so CI can consume results.

**Severity policy:** spec-normative limits are errors; advisory guidance is a
warning, escalatable with `--strict`.

**Out of scope:** script executability — the original `<TBD>` listed it, but the
spec states no permission-bit requirement and the check is meaningless on
Windows. Revisit if the spec adds one.

**Done when:** a malformed skill that today passes `validate` fails it — and
reports the same inventory on case-sensitive and case-insensitive filesystems.

### Phase 3 — Adapter conformance tests
**Why:** vendor paths and formats are provisional facts, recorded today as prose
in `notes` fields in the adapter registry. Nothing detects when a vendor moves.
**Scope:**
- A table-driven test per adapter asserting projected paths and file shapes.
- <TBD: is there any way to check a vendor's *actual* current convention
  automatically, or is this necessarily manual review on a cadence?>

---

## Then (release and contribution ergonomics)

### Phase 4 — Automated release
**Why:** releases currently depend on a maintainer's laptop being logged into
npm. Encoded today in `agents/skills/release-check/SKILL.md` as a manual
procedure.
**Scope:** GitHub Actions release job on tag push, using npm trusted publishing
or an `NPM_TOKEN` secret.

### Phase 5 — Linting and static analysis
**Why:** there is no linter or formatter in the repo today — style is maintained
by hand and by review. This is fine at one contributor and stops being fine at
three.
**Scope:** <TBD: pick one — Biome (single tool, fast, zero-config-ish) or
ESLint + Prettier (conventional, more moving parts). Add to the CI job.>

---

## Future (incoming)

Reserved for feature work added after the foundation phases land. Add new
entries here as small phases (one shippable change each).

Candidates, unsequenced:

- Additional vendor adapters as the ecosystem grows (Windsurf, Zed, Continue, …).
- `agnes doctor` — diagnose a project whose vendor trees drifted from core.
- Round-trip fidelity tests for `agnes import`.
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

<TBD: shipped phases land here. Empty at scaffold time — Phase 0 moves here once
PR #1 merges.>
