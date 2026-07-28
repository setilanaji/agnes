# Requirements — Deepen `agnes validate`

## Context

`agnes validate` is the command that turns agnes's portability claim into
something CI can enforce. Its output line says `rules: agentskills.io (name,
description, dir match)` — an honest admission that it checks three things out of
the spec's full surface.

That thinness is now measurable. Probing `validateSkillFrontmatter`
(`src/core/frontmatter.ts:161`) against the examples in the
[agentskills.io specification](https://agentskills.io/specification) found four
frontmatter constraints the spec states normatively and agnes does not check at
all, plus one rule that measures the wrong quantity. A skill with a
1,200-character `compatibility` field — double the spec's stated maximum — passes
`agnes validate` clean today.

A fifth defect is worse than a missing rule, because it is silent and
platform-dependent. `discoverSkills` (`src/core/skills.ts:17`) tests for the
manifest with `fs.existsSync(path.join(dir, "SKILL.md"))`. On macOS (APFS,
case-insensitive) that call returns `true` for a directory containing `skill.md`,
so the skill validates clean. On Linux — CI, and most contributors' machines —
the same directory is skipped entirely: invisible to `validate`, yet still
projected into every vendor tree by `sync`. A tool whose entire purpose is
portability currently reports a different skill inventory depending on the
developer's filesystem.

This phase closes those gaps and adds `--json` so the result is consumable by CI
rather than only by a human reading a terminal.

## Scope

### In

- **Spec conformance rules** in `src/core/frontmatter.ts` for every constraint
  agentskills.io states: `compatibility` length, `metadata` value types,
  `allowed-tools` type, `license` type, and the closed frontmatter field set.
- **Fix the body-size metric.** The spec says "Keep your main `SKILL.md` under
  500 lines"; agnes approximates with `bodyLength > 500 * 80` characters. Count
  lines.
- **Fix case-sensitive manifest discovery** in `src/core/skills.ts` so a
  directory containing `skill.md` is reported identically on macOS and Linux.
- **Structural checks:** warn when a relative file reference in the body points
  at a file that does not exist, and when it is nested more than one level deep.
- **`--json` output** on `agnes validate`, rendered in
  `src/commands/validate.ts`.
- Tests for each new rule, flat in `test/`.

### Out

- **Script executability checks.** Listed in the roadmap's original `<TBD>`, but
  the spec says only that scripts "should be self-contained or clearly document
  dependencies" — it states no permission-bit requirement, and a mode check is
  meaningless on Windows. Deferred until there is a spec rule to enforce.
- **Validating `AGENTS.md` or `agnes.yaml`.** This phase is scoped to skills.
- **Auto-fixing.** `validate` reports; it does not rewrite user content. Mutating
  skill files would violate the mission's top constraint.
- **Network validation** (resolving license identifiers against SPDX, checking
  URLs). agnes makes no network calls at runtime — see `tech-stack.md`
  § *What is intentionally NOT here*.
- **A JSON Schema dependency** (ajv or similar). Runtime deps stay at two.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Severity policy | Spec-normative limits are **errors**; advisory guidance is a **warning** escalatable with `--strict` | Matches the existing two-level `SkillValidationIssue` model and the spec's own language — "Max 500 characters" is normative, "Keep under 500 lines" is advice |
| Backwards compatibility | Accepted breakage for genuine spec violations | A skill with an oversized `compatibility` field is invalid per the spec; reporting it is the point of the phase. Warnings-only would mean "Done when" holds only under `--strict` |
| Unknown top-level fields | Warning, not error | The spec defines six fields and says extra properties belong under `metadata`, but does not explicitly forbid unknown keys. Catches `licence:` / `allowed_tools:` typos without failing conformant-but-extended skills |
| Wrong-case manifest | Error | The skill is invisible to agents on case-sensitive filesystems. Silent divergence between macOS and Linux is the worst failure mode for a portability tool |
| `--json` and stdout | JSON mode prints **only** the JSON document to stdout; human lines are suppressed | CI must be able to pipe stdout to `jq` without stripping decoration |
| Where rules live | Rule evaluation in `core/`, all rendering in `commands/validate.ts` | `tech-stack.md` § *Layering rules*: core modules do not print or set `process.exitCode` |
| Exit codes | Unchanged: errors → 1; warnings → 1 only under `--strict` | Existing contract in `src/commands/validate.ts:54`; `--json` must not alter it |

## Rule inventory

The full rule set after this phase. **Status** is the state today, before any
work on this branch.

| Code | Level | Rule | Spec source | Status |
|---|---|---|---|---|
| `missing-name` | error | `name` required | Required: Yes | present |
| `name-too-long` | error | `name` ≤ 64 chars | "Max 64 characters" | present |
| `name-invalid` | error | lowercase alnum + single hyphens, no leading/trailing | "Must not start or end with a hyphen", "Must not contain consecutive hyphens" | present |
| `name-mismatch` | error | `name` equals parent directory | "Must match the parent directory name" | present |
| `missing-description` | error | `description` required, non-empty | Required: Yes | present |
| `description-too-long` | error | `description` ≤ 1024 chars | "Max 1024 characters" | present |
| `description-short` | warning | `description` < 20 chars | advisory ("Should describe both what and when") | present |
| `compatibility-too-long` | **error** | `compatibility` ≤ 500 chars | "Max 500 characters" | **new** |
| `compatibility-empty` | **error** | `compatibility` non-empty when present | "Must be 1-500 characters if provided" | **new** |
| `metadata-type` | **error** | `metadata` values are strings | "A map from string keys to string values" | **new** |
| `allowed-tools-type` | **error** | `allowed-tools` is a string | "A space-separated string of tools" | **new** |
| `license-type` | **error** | `license` is a string | "License name or reference to a bundled license file" | **new** |
| `unknown-field` | **warning** | top-level key outside the spec's six | spec defines a closed set; extras belong under `metadata` | **new** |
| `body-long` | warning | body > 500 **lines** | "Keep your main `SKILL.md` under 500 lines" | **metric fix** |
| `manifest-case` | **error** | manifest is exactly `SKILL.md` | "a directory containing, at minimum, a `SKILL.md` file" | **new** |
| `reference-missing` | **warning** | a `scripts/`, `references/`, or `assets/` reference resolves to an existing file | "use relative paths from the skill root" | **new** |
| `reference-deep` | **warning** | such a reference is at most one level deep | "Keep file references one level deep from `SKILL.md`" | **new** |

Both reference rules apply only to the spec's three bundle directories. Scoping
them there was decided by measurement, not by reading — see `validation.md` § 4.

## Constraints

- **Never clobber user data** (`mission.md` § *Top constraint*). `validate` is
  read-only and must stay read-only — no auto-fix, no rewriting frontmatter.
- **Solo developer wins** (`mission.md` § *Who we serve*). Error messages must
  say what to change, not merely which rule fired.
- **Layering** (`tech-stack.md` § *Layering rules*). `core/*` returns results;
  `commands/*` prints and sets `process.exitCode`.
- **No new runtime dependency** (`tech-stack.md` § *Core libraries*). Rules are
  hand-written; no schema-validation library.
- **No network at runtime** (`tech-stack.md` § *What is intentionally NOT here*).
- **Node ≥ 20, ESM, `.js` import extensions** (`AGENTS.md` § *Conventions*).
- **Tests stay flat in `test/`** — `test/**` globs silently match nothing under
  bash (`AGENTS.md` § *Gotchas*).

## References

- Branch: `deepen-validate`, branched from `main`
- Roadmap entry: `specs/roadmap.md` → Phase 2
- Spec: https://agentskills.io/specification (fetched 2026-07-28)
- Reference validator, for cross-checking rule interpretations:
  https://github.com/agentskills/agentskills/tree/main/skills-ref
- No sibling spec — this is the first per-feature spec directory in this repo.

### Files this phase touches

- `src/core/frontmatter.ts` — `validateSkillFrontmatter`, `SkillValidationIssue`
- `src/core/skills.ts` — `discoverSkills`, `SkillPackage`
- `src/commands/validate.ts` — `runValidate`, rendering, exit code
- `src/cli.ts:95-102` — `validate` subcommand wiring, add `--json`
- `test/frontmatter.test.ts` — extend
- `test/validate.test.ts` — new, flat in `test/`
- `README.md` — `--json` in the flags list
