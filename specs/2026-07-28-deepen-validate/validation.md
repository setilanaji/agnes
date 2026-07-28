# Validation — Deepen `agnes validate`

The bar is **a malformed skill that passes `agnes validate` today fails it after
this phase, on both a case-insensitive and a case-sensitive filesystem, with no
change to exit-code semantics for skills that were already valid.**

That restates Phase 2's "Done when" from `specs/roadmap.md`, with the
cross-platform clause added because § 3 below found a defect the original
criterion did not anticipate.

## 1. Build gate (local)

- [x] `npm run typecheck`
- [x] `npm run build`
- [x] `npm test` — 56 tests, 0 failures
- [x] `node dist/cli.js validate` on this repo — `agents/skills/release-check/`
      still validates clean.

> **Caveat on the typecheck box.** `tsconfig.json` sets `"exclude": [… "test"]`,
> so `npm run typecheck` does not cover `test/**` at all. This was found when a
> stale `bodyLength` call in `test/frontmatter.test.ts` left typecheck green and
> was caught only by the test run. Green here means `src/` typechecks; it says
> nothing about test code. Candidate for Phase 5.

## 2. Rule matrix

Each row is a fixture skill under a temp skills root. "Today" is the verified
behavior on `main` as of 2026-07-28; rows marked ✗ are the regressions this
phase exists to close.

| # | Fixture | Today | Expected after |
|---|---|---|---|
| 2.1 | Valid minimal skill (`name` + `description`) | clean | clean ✅ |
| 2.2 | `compatibility` of 600 chars | ✗ clean | `error: compatibility-too-long` ✅ |
| 2.3 | `compatibility:` present but empty | ✗ clean | `error: compatibility-empty` ✅ |
| 2.4 | `compatibility` of exactly 500 chars | clean | clean (boundary) ✅ |
| 2.5 | `allowed-tools: Bash(git:*) Bash(jq:*) Read` | clean | clean ✅ no regression |
| 2.6 | `metadata:` with an unquoted numeric value | ✗ clean | `error: metadata-type` ✅ |
| 2.7 | `license: true` | ✗ clean | `error: license-type` ✅ |
| 2.8 | `totally-made-up-field: yes` | ✗ clean | `warning: unknown-field` ✅ |
| 2.9 | `licence:` (British spelling typo) | ✗ clean | `warning: unknown-field` ✅ |
| 2.10 | 600-line body (5,289 chars) | ✗ clean | `warning: body-long` ✅ |
| 2.11 | 50,000-char body on 100 lines | `warning: body-long` | clean ✅ old proxy was the wrong metric |
| 2.12 | Body links `references/REFERENCE.md`, file absent | ✗ clean | `warning: reference-missing` ✅ |
| 2.13 | Body links `references/deep/nested/X.md`, file present | ✗ clean | `warning: reference-deep` ✅ |
| 2.14 | Body links `https://example.com/x.md` | clean | clean ✅ external URLs not checked |
| 2.15 | `name: pdf--processing` (consecutive hyphens) | `error: name-invalid` | unchanged ✅ |
| 2.16 | `name` mismatching parent directory | `error: name-mismatch` | unchanged ✅ |
| 2.17 | No frontmatter at all | `error: missing-name` + `missing-description` | unchanged ✅ |
| 2.18 | Body links `scripts/<name>.sh` (placeholder) | n/a | clean — added after the matrix was written; templates must not warn ✅ |

Rows 2.6 and 2.7 were narrowed from the original wording. They said "nested map
or sequence value" and "`license:` as a sequence" — but the hand-rolled parser
does not build sequences at all, so those fixtures were not expressible. The
realistic violation is an unquoted scalar of the wrong type (`version: 1.0`,
`license: true`), which is what `rawScalarIsNonString` now catches.

## 3. Cross-platform gate

The defect this section exists for: `discoverSkills` probes
`fs.existsSync(path.join(dir, "SKILL.md"))`, which is case-insensitive on APFS.

| # | Scenario | macOS before | Linux before | After, both |
|---|---|---|---|---|
| 3.1 | Directory contains `SKILL.md` | discovered, clean | discovered, clean | unchanged ✅ |
| 3.2 | Directory contains `skill.md` | ✗ discovered, **clean** | ✗ **not discovered at all** | `error: manifest-case` ✅ |
| 3.3 | Directory contains `SKILLS.md` only | not discovered | not discovered | **resolved: not a skill**, still skipped silently ✅ |
| 3.4 | `sync` vs `validate` reporting for 3.2 | ✗ diverge | ✗ diverge | agree ✅ |

**Correction to 3.4 as originally written.** This row said the two commands
disagreed on *inventory*, which overstated it. `materializeDir` projects the
whole skills root wholesale; `discoverSkills` only feeds the `skills=N` banner
and the "no skills found" warning. The files always shipped to every vendor tree
regardless of casing — what diverged was the reporting, and on Linux that
reporting was silent. The user-visible consequence was the same (a broken skill
shipped unremarked), but the mechanism is worth stating correctly.

- [x] 3.2 asserted in `test/validate.test.ts`, along with `SKILL.MD`, the
      combined manifest-case-plus-frontmatter-issue case, and the not-a-skill
      case for 3.3.
- [x] Test is **platform-independent by construction**: only one casing ever
      exists on disk, so no fixture requires a case-sensitive filesystem to
      express. The fix removed the case-folding syscall entirely —
      `entries.includes("SKILL.md")` is an exact comparison against names
      `readdirSync` reports verbatim on both platforms.
- [x] **Green in CI on Linux** — [run 30326758056](https://github.com/setilanaji/agnes/actions/runs/30326758056)
      on PR #4, `ubuntu-latest`, Node 20 and 22. Reasoning is now evidence.
      Verified the *count* as well as the result: 56 tests / 56 pass on Linux,
      identical to local, which rules out the repo's known failure mode of a
      test glob silently matching nothing under bash.

## 4. Backwards-compatibility check — MEASURED

Corpus: **190 unique third-party skills** collected from `~/.claude/` on the
development machine (personal, plugin, and marketplace skills). Duplicate
directory names were *skipped*, not renamed — an earlier pass that renamed them
manufactured 47 bogus `name-mismatch` errors and had to be discarded.

- [x] This repo's `agents/skills/` → clean.
- [x] Third-party corpus measured.

**Result: no skill newly fails.** All 6 errors come from rules that already
existed on `main`; every new error-level rule fired zero times.

| Code | Level | Hits | New? |
|---|---|---|---|
| `reference-missing` | warning | 74 | new |
| `body-long` | warning | 65 | metric changed |
| `unknown-field` | warning | 24 | new |
| `reference-deep` | warning | 7 | new |
| `name-mismatch` | error | 4 | pre-existing |
| `description-too-long` | error | 1 | pre-existing |
| `missing-description` | error | 1 | pre-existing |

`compatibility-too-long`, `compatibility-empty`, `metadata-type`,
`license-type`, `allowed-tools-type`, `manifest-case`: **0 hits each.** The
severity decision in `requirements.md` — spec limits as errors — costs nothing
against real-world skills.

- [x] `unknown-field` as a warning is confirmed correct. 24 hits; as an error it
      would have newly failed roughly 24 skills for a rule the spec does not
      state normatively.

### Rule narrowed by this measurement

The first run produced **85** `reference-missing` hits. Inspection showed 11 were
false positives of a kind no existence check should produce:

- illustrative filenames inside example tables — an ADR skill documenting an
  index format with `| [0001](0001-use-postgresql.md) | … |`
- cross-skill links such as `../container-security/SKILL.md`
- generic placeholders (`file.md`, `link`) in documentation *about* markdown

All 74 true positives pointed into `scripts/`, `references/`, or `assets/`, so
both reference rules now apply only to those. Re-measured: `reference-missing`
85 → 74 with zero false positives remaining, `reference-deep` 13 → 7, total
warnings 187 → 170, fully-clean skills 81 → 85.

This is the one design change in the phase driven by evidence rather than by
reading the spec, and it would not have surfaced without running against a real
corpus.

## 5. `--json` contract

- [x] `agnes validate --json` stdout parses with `JSON.parse` — nothing else on
      stdout.
- [x] `agnes validate --json | jq …` succeeds against a real fixture tree.
- [x] Exit code identical between `--json` and human mode, with and without
      `--strict` — all four combinations verified end to end.
- [x] `--json --strict` promotes warnings to a failing exit code, matching human
      mode.
- [x] Empty skills root: valid JSON with `summary.skills == 0`.

## 6. Documentation

- [x] `README.md` useful-flags block lists `agnes validate --json`.
- [x] The human-mode `rules:` banner no longer claims
      `(name, description, dir match)`.

## Done = mergeable

- [x] §§ 1, 2, 5, 6 complete.
- [x] The parser-typing question in `plan.md` § 1.1 resolved and recorded —
      shipped as a real error, no caveat needed.
- [x] **§ 3.2 seen green in CI on Linux** — run 30326758056, Node 20 + 22.
- [x] **§ 4 blast radius** measured: 190 real skills, zero newly failing. Carry
      the table above into the PR description.
- [ ] Roadmap Phase 2 moved to `## Done` only after publication, per the
      roadmap's own operating principle.
