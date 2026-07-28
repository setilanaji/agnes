# AGENTS.md

> Ambient project guidance for coding agents (open standard — https://agents.md).
> Managed with [agnes](https://github.com/setilanaji/agnes): edit this file and `agents/skills/`, then run `agnes sync`.

agnes keeps one core set of agent config (`AGENTS.md`, `agents/skills/**`, `agents/mcp.json`)
and projects it into each vendor's discovery path. This repo manages itself with agnes —
the `.claude/`, `.cursor/`, `.grok/`, `.agents/` trees here are generated, not authored.

## Setup

- Install deps: `npm install`
- Build: `npm run build` (tsc → `dist/`)
- Run tests: `npm test`
- Run one test file: `node --import tsx --test test/mcp.test.ts`
- Run one test by name: add `--test-name-pattern "<regex>"` to the above
- Typecheck: `npm run typecheck`
- Run the CLI from source: `npm run dev -- <command>`
- Run the built CLI: `node dist/cli.js <command>`

CI (`.github/workflows/ci.yml`) runs `typecheck` → `build` → `test` on Node 20 and 22.

## Layout

| Path | Role |
|------|------|
| `src/cli.ts` | commander wiring — one subcommand per file in `src/commands/` |
| `src/commands/**` | user-facing command implementations |
| `src/core/**` | primitives: adapter registry, linking, frontmatter, MCP projection |
| `src/core/agents.ts` | the vendor adapter registry — add new vendors here |
| `src/core/mcp.ts` | per-vendor MCP format translation and secret scanning |
| `test/**` | `node --test` suites, flat (no subdirectories — see below) |

## Architecture

**One core, many adapters.** `AGENTS.md`, `agents/skills/**`, and `agents/mcp.json` are the
only editable inputs; every vendor tree is a projection of them. Supporting a new tool is
normally *one entry* in the `AGENTS` registry in `src/core/agents.ts` (project skill path,
global skill path, whether it reads `AGENTS.md`, optional shell file) — the sync, status,
and import commands all read that registry rather than hardcoding vendors.

**What `agnes sync` does, in order** (`src/commands/sync.ts`):

1. Load `agnes.yaml`, merged over `DEFAULT_CONFIG` — every command must still work with no
   config file present.
2. Discover skills: immediate subdirectories of the core skills dir containing `SKILL.md`.
3. For each configured adapter, materialize the core skills dir at `agent.projectSkills`
   (symlink or copy). Targets are deduplicated — `codex`, `gemini-cli`, and `universal` all
   resolve to `.agents/skills`, which must be linked once, not three times.
4. Write shell files (`CLAUDE.md`, `GEMINI.md`) for vendors that do not read `AGENTS.md`.
5. Project the MCP catalog when `mcp.sync` is on.

**Idempotency is marker-based.** Re-running sync must be safe, and agnes must be able to tell
its own output from a user's files. Three markers do that:

- `.agnes-managed` inside a copied skills dir — `materializeDir` will replace a tree agnes
  created, but refuses a non-empty tree it did not (without `--force`).
- `<!-- agnes:shell:start -->` / `:end` in `CLAUDE.md` and `GEMINI.md` — only that block is
  regenerated; prose outside it is preserved. `--force` rewrites the whole file.
- `# >>> agnes:mcp:start` / `# <<< agnes:mcp:end` in `.grok/config.toml` — same contract for
  merging into a config file agnes does not own.

Any new generated artifact should carry an equivalent marker.

**`--dry-run` must not touch the filesystem, including indirectly.** Each write path needs a
matching dry-run branch. The subtle case: `runInit` passes its in-memory config down to
`runSync`, because on a dry run `agnes.yaml` was never written and `runSync` would otherwise
reload defaults and preview the wrong adapter set. `test/init-dryrun.test.ts` asserts the tree
is byte-for-byte unchanged after a dry run.

**MCP is a translation layer** (`src/core/mcp.ts`). One canonical JSONC catalog fans out into
five dialects: `mcpServers` for `.mcp.json` / `.cursor/mcp.json`, `servers` with an explicit
`type: http|stdio` for `.vscode/mcp.json`, and `[mcp_servers.*]` TOML for Grok and the Codex
fragment. Secret scanning walks every string value in the catalog and warns; `--strict-secrets`
promotes those warnings to a failed run.

**Commands own their exit status.** They print human-readable lines and set `process.exitCode`
instead of throwing — tests call `runInit` / `runValidate` in-process and assert on that code,
so a command that throws to top level breaks the suite rather than reporting a failure.

## Conventions

- ESM only (`"type": "module"`). Use `.js` extensions in relative imports — `NodeNext` resolution requires it.
- Node >= 20. Do not use APIs newer than Node 20 without bumping `engines`.
- Keep runtime dependencies minimal. Currently only `commander` and `yaml`; adding one is a deliberate decision, not a convenience.
- Prefer small, focused changes. Match existing style in the touched files.
- Do not commit secrets.

## Gotchas

- **Test globs must stay single-level.** `test/**/*.test.ts` relies on zsh globstar; under bash (CI) it collapses to `test/*/*.test.ts`, matches nothing, and the suite silently does not run. Tests live flat in `test/`.
- **Vendor directories are generated.** Never hand-edit `.claude/skills`, `.cursor/skills`, `.agents/skills`, `.grok/`, `.mcp.json`, or `.vscode/mcp.json`. Edit core and run `agnes sync`. To pull in a skill a third-party installer dropped into a vendor path, use `agnes import <vendor>`.
- **`dist/` is gitignored but published.** `files` in package.json ships `dist` and `src`; source maps need `src` present to resolve.
- **`SKILL.md` frontmatter uses a hand-rolled parser**, not the `yaml` dependency (`src/core/frontmatter.ts`). It covers a deliberate subset: `>-` folded scalars, quoted multi-line values, and one level of nesting under `metadata`. Supporting a new frontmatter shape means extending that parser and its test — the `yaml` dep is for `agnes.yaml` only.

## Skills

Invokable workflows live under `agents/skills/` (Agent Skills format: https://agentskills.io).
Each skill is a folder with `SKILL.md`. Vendor paths are **adapters** — do not edit them by hand; run `agnes sync`.

## MCP

Tool connections are catalogued in `agents/mcp.json` (JSONC). Use `${ENV}` placeholders for
anything secret — `agnes sync` warns on secret-shaped literals, and `--strict-secrets` fails the run.

## Boundaries

- Never invent dependencies or APIs that are not in this repo.
- Ask before destructive operations (force-push, dropping data, publishing to npm).
- `npm publish` is irreversible past 72h and version numbers can never be reused — confirm before running it.
