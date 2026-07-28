# Plan — Deepen `agnes validate`

Task groups ordered by dependency. Groups 1–6 are implemented; what remains is
the merge train and the checks that need CI or an external corpus.

Groups from the standard sequence that do not apply to a Node CLI (persistence
layer, DI wiring, UI surface, device QA, staged rollout) are omitted rather than
padded.

## 1. Rule engine — `src/core/frontmatter.ts`

The spec-conformance rules. All evaluation stays in core: return
`SkillValidationIssue[]`, print nothing, set no exit code.

- [x] Add a `SPEC_FIELDS` constant naming the six spec fields (`name`,
      `description`, `license`, `compatibility`, `metadata`, `allowed-tools`).
      Drive the `unknown-field` check from it so the list has one home.
- [x] `compatibility-too-long` (error) — > 500 chars.
- [x] `compatibility-empty` (error) — present but empty/whitespace. The spec says
      1–500 *if provided*, so absent is fine and empty is not.
- [x] `metadata-type` (error) — any non-string value. Reports the offending key.
      Shipped as a full error, not a partial check — see 1.1.
- [x] `allowed-tools-type` (error) — non-string.
- [x] `license-type` (error) — non-string.
- [x] `unknown-field` (warning) — top-level key not in `SPEC_FIELDS`. Message
      suggests moving it under `metadata`.
- [x] **Bug fix —** `body-long` measured the wrong quantity: it fired at
      `bodyLength > 500 * 80` characters (40,000) as a proxy for the spec's
      "under 500 lines". A 600-line body is 5,289 characters and warned nothing.
      Now counts lines via `countLines` in `core/skills.ts`.
- [x] **Bug fix (found while testing) —** the first `countLines` counted a
      phantom trailing line for any body ending in a newline, which is most of
      them. A 500-line file measured 501 and tripped the bar one line early. A
      trailing newline now terminates the last line rather than starting one.
      Locked by a direct unit test over `""`, `"\n"`, `"a"`, `"a\n"`, CRLF.
- [x] Update the human-mode `rules:` banner, which claimed
      `(name, description, dir match)` and became wrong the moment these rules
      landed. Pulled forward from group 4 because leaving it would have shipped
      an inconsistency.

### 1.1 Parser prerequisite — RESOLVED

**Decision: preserve the raw scalar text.** `parseSkillMd` now returns
`rawScalars`, a map of field → pre-`unquote` text (`metadata.<key>` for nested
fields), and `rawScalarIsNonString` classifies it against the YAML 1.2 core
schema. Block and quoted-multiline scalars are always strings and are
deliberately not recorded.

- [x] Chosen over the "document the limit" path because the cost turned out to
      be small — the parser already had the raw text in hand at both assignment
      sites, so preserving it was two lines rather than a parser rewrite.
- [x] Consequence: `metadata-type` ships as a real error. `version: 1.0` is
      caught; `version: "1.0"` passes. No rule-inventory caveat needed.

## 2. Discovery — `src/core/skills.ts`

- [x] **Bug fix —** `discoverSkills` probed for the manifest with
      `fs.existsSync(path.join(dir, "SKILL.md"))`, which is case-insensitive on
      APFS. A directory containing `skill.md` validated clean on macOS and was
      skipped entirely on Linux. Now a `findManifest` helper reads the directory
      entries and matches the exact byte string `SKILL.md`.
- [x] Emit `manifest-case` (error) when a case-variant manifest is the only
      candidate, rather than silently skipping the directory.
- [x] A directory with no case-variant of `SKILL.md` at all (e.g. only
      `SKILLS.md`) is still not a skill and is still skipped silently. This
      resolves the open question in `validation.md` § 3.3.
- [x] **Correction to the original scope note.** This entry claimed `sync`
      "projects the directory that `validate` cannot see", implying discovery
      drove projection. It does not: `materializeDir` symlinks or copies the
      whole skills root wholesale, and `discoverSkills` only feeds the `skills=N`
      banner count and the "no skills found" warning. So the pre-fix divergence
      was in *reporting* — on Linux the count under-reported and validate stayed
      silent — while the files shipped to every vendor tree either way. The fix
      makes the reporting consistent; what gets projected never differed.

## 3. Structural checks — `src/core/skills.ts` or a new `core/references.ts`

- [x] Extract relative markdown links and bare `scripts/…` / `references/…` /
      `assets/…` mentions from the body, deduplicated.
- [x] `reference-missing` (warning) — target does not exist on disk. Skips
      absolute URLs, anchors, absolute paths, and `mailto:`.
- [x] `reference-deep` (warning) — target is more than one directory below the
      skill root, per "Keep file references one level deep from `SKILL.md`".
- [x] **Placement decided: a new `core/references.ts`.** The extraction needed
      two regexes plus external/placeholder filtering, which is more than a
      helper's worth of logic in `core/skills.ts`. No markdown parser added.
- [x] Added beyond the original scope: skip placeholder templates like
      `scripts/<name>.sh` and `references/{topic}.md`. Without this, any skill
      documenting a naming convention would emit false `reference-missing`
      warnings.

## 4. JSON output — `src/commands/validate.ts` + `src/cli.ts`

- [x] Add `--json` to the `validate` subcommand (`src/cli.ts:95-102`), alongside
      the existing `--strict`.
- [x] In JSON mode, **suppress all human output** — stdout must be a single
      parseable document so CI can pipe it to `jq`. Diagnostics, if any, go to
      stderr.
- [x] Shape (v1, additive changes only after this ships):
      ```json
      {
        "version": 1,
        "skillsRoot": "agents/skills",
        "summary": { "skills": 3, "errors": 1, "warnings": 2 },
        "skills": [
          {
            "name": "hello-agnes",
            "path": "agents/skills/hello-agnes",
            "ok": false,
            "issues": [
              { "level": "error", "code": "compatibility-too-long",
                "message": "compatibility must be ≤500 chars (got 1200)" }
            ]
          }
        ]
      }
      ```
- [x] Exit code semantics unchanged: errors → 1; warnings → 1 only under
      `--strict`. Verified across all four mode/strict combinations, end to end.
- [x] **Regression caught during the refactor —** extracting `renderHuman` moved
      the empty-skills-root early return, which had carried
      `process.exitCode = opts.strict ? 1 : 0`. Dropping it silently made an
      empty root pass under `--strict`. Restored verbatim, with a comment
      pinning it so `--json` cannot change exit semantics.
- [x] Banner updated (already pulled forward in group 1); now also lists
      `references`.

## 5. Tests — `test/` (flat, no subdirectories)

- [x] Extend `test/frontmatter.test.ts`: one case per new rule code, asserting
      both the code and its level.
- [x] New `test/validate.test.ts`: end-to-end over a fixture skills tree built in
      `os.tmpdir()`, following the pattern in `test/init-dryrun.test.ts`.
- [x] Regression: the 600-line / 5,289-char body from the probe now warns.
- [x] Regression: a directory containing `skill.md` produces `manifest-case`.
- [x] That assertion seen green in CI on Linux — run 30326758056, Node 20 + 22,
      56/56 on both. See `validation.md` § 3.
- [x] `--json` contract: stdout parses as JSON; `--json` and human mode produce
      identical exit codes for the same fixture, strict and non-strict.
- [x] **Test bug caught by two failures —** the `--json` fixtures wrote skills to
      the temp root, but `runValidate` resolves `<cwd>/agents/skills` from
      config, so they ran against an empty tree. Two assertions failed outright;
      the two exit-code assertions were *passing vacuously* off the empty-root
      path. Fixtures now write where config points.
- [x] Backwards-compat: `agents/skills/release-check/` still validates clean.

## 6. Documentation

- [x] `README.md` — `agnes validate --json` added to the useful-flags block.
- [x] `AGENTS.md` — confirmed no change needed; the *Skills* section describes
      the layout, not the rule set.
- [x] `specs/tech-stack.md` — no new dependency, so no version table change.
      `core/references.ts` is new but the *Key modules* table lists primitives,
      not every file; left alone deliberately.

## 7. Merge train

- [x] `npm run typecheck && npm run build && npm test` green locally.
- [x] CI green on Node 20 and 22 — the case-sensitivity assertion is confirmed.
- [ ] Self-check: run `agnes validate --json` on this repo and on a scratch
      project with deliberately malformed skills.
- [x] PR to `main` — [#4](https://github.com/setilanaji/agnes/pull/4). Carries
      the § 4 blast-radius table; measurement showed no skill newly fails, so
      the anticipated breakage did not materialize.
- [x] Coordinate with Phase 1 (`harden-init`, PR #3). **The predicted conflict
      does not exist.** Both branches edit `specs/roadmap.md`, but in
      non-overlapping regions — Phase 1 touches the Phase 0/1 entries and the
      Done section, Phase 2 touches only the Phase 2 entry. Verified twice:
      `git merge-tree` exits 0, and a real `git merge --no-commit` in a throwaway
      worktree reports zero conflicted files, auto-merging `README.md`,
      `specs/roadmap.md`, and `src/cli.ts`. Either merge order works.
- [ ] Move Phase 2 under `## Done` in `specs/roadmap.md` once published — per the
      roadmap's own bar, publication to npm, not merge.
