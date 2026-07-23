# Tech Stack

The canonical record of what this codebase is built on and what the current
version constraints are. When choosing a library or pattern for new work, defer
to what is already here.

Versions below are copied from `package.json` and `tsconfig.json` as of
**0.2.2**. Update this file when those change.

## Platform

| Item | Value | Notes |
|---|---|---|
| Target platform | Node.js CLI | No browser, no runtime service |
| Language | TypeScript 5.8.2 | `strict: true` |
| Module system | ESM only | `"type": "module"` in package.json |
| Compile target | ES2022 | `tsconfig.json` |
| Module resolution | NodeNext | Relative imports **must** carry `.js` extensions |
| Node requirement | `>=20` | `engines.node`; CI verifies 20 and 22 |
| npm package | `agnes-sync` | Binary is `agnes`; unscoped `agnes` is taken by an unrelated package |
| Current version | 0.2.2 | |
| License | MIT | |

## Build system

| Item | Value | Notes |
|---|---|---|
| Build tool | `tsc` | `npm run build` → `dist/` |
| Dev runner | `tsx` 4.19.3 | `npm run dev -- <cmd>` runs from source |
| Lockfile | `package-lock.json` | npm, not pnpm/yarn |
| Code style | **None today** | No linter or formatter — maintained by review. Roadmap Phase 5 |
| Static analysis | **None today** | Roadmap Phase 5 |
| Typecheck | `npm run typecheck` | `tsc --noEmit` |
| Declarations + source maps | emitted | `declaration: true`, `sourceMap: true` — `src/` must ship for maps to resolve |
| CI | `.github/workflows/ci.yml` | typecheck → build → test, matrix Node 20 / 22 |

## Architecture

A thin commander CLI over a set of pure-ish core primitives. Commands own user
interaction and process exit codes; core owns filesystem and format logic.

```
src/cli.ts        — commander wiring, one subcommand per commands/ file
src/commands/*    — user-facing command implementations, printing + exit codes
src/core/*        — primitives: adapter registry, linking, frontmatter, MCP
```

### Layering rules (enforced by code review)

- `commands/*` depends on `core/*`. Never the reverse.
- `commands/*` should not import another `commands/*`.
- Core modules do not print to stdout or set `process.exitCode`; they return
  results and let commands render them.

### Key modules

| Module | Role |
|---|---|
| `core/agents.ts` | Vendor adapter registry. **Adding a vendor is one entry here.** |
| `core/mcp.ts` | Per-vendor MCP format translation + secret scanning. Largest module (~500 lines) |
| `core/link.ts` | Symlink/copy projection |
| `core/frontmatter.ts` | SKILL.md frontmatter parsing |
| `core/config.ts` | `agnes.yaml` load/defaults |
| `core/shells.ts` | Generated `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` shells |
| `core/skills.ts` | Skill discovery + issue collection |

## Core libraries (locked-in, do not swap without reason)

Runtime dependencies are deliberately minimal — adding one is a decision, not a
convenience.

| Concern | Library | Version |
|---|---|---|
| CLI parsing | `commander` | ^13.1.0 |
| YAML (`agnes.yaml`) | `yaml` | ^2.7.1 |

| Dev concern | Library | Version |
|---|---|---|
| TypeScript | `typescript` | ^5.8.2 |
| TS execution | `tsx` | ^4.19.3 |
| Node types | `@types/node` | ^22.13.10 |

Testing uses the **built-in `node --test` runner** — no Jest, no Vitest, no
assertion library beyond `node:assert`.

## Vendor adapters

Six registered in `core/agents.ts`. Codex and Gemini CLI share `.agents/skills`
with `universal`, so sync dedupes them onto one target.

| Adapter | Project skills | Shell file |
|---|---|---|
| `universal` | `.agents/skills` | — |
| `claude-code` | `.claude/skills` | `CLAUDE.md` |
| `codex` | `.agents/skills` | — (reads AGENTS.md) |
| `cursor` | `.cursor/skills` | — (reads AGENTS.md) |
| `grok` | `.grok/skills` | — |
| `gemini-cli` | `.agents/skills` | `GEMINI.md` |

MCP projection targets: `mcp-json` (`.mcp.json`), `cursor`, `vscode`
(different key: `servers` not `mcpServers`), `grok` (TOML), `codex-fragment`
(TOML fragment for manual merge).

## Cross-cutting patterns

- Commands print human-readable status lines and set `process.exitCode` rather
  than throwing to top level.
- Every write path reports what it did: `create` / `ok` / `skip`, with a reason.
- Sync is idempotent — a second run reports `already linked` and changes nothing.
- Destructive operations require explicit `--force`.
- Vendor trees are **generated artifacts**. Never hand-edit; `agnes import`
  is the one path back into core.

## Security posture

- **No secrets in VCS.** `agents/mcp.json` holds `${ENV}` placeholders only.
- **Secret scanning on sync.** `core/mcp.ts` matches Bearer tokens, `sk-` keys,
  long hex, `ghp_` GitHub tokens, and `xox*` Slack tokens; warns by default,
  fatal under `--strict-secrets`.
- `.gitignore` excludes `.env`, `.env.*`, `dist/`, `node_modules/`, `*.log`.
- Publishing credentials are never handled by tooling or agents — `npm login`
  is a human action. See `agents/skills/release-check/SKILL.md`.

## Versioning and release

- **Commit format:** sentence-case imperative subject, optional body explaining
  the why. Not Conventional Commits. `npm version` produces bare-version commits
  (`0.2.2`).
- **Branch model:** trunk-based on `main`; feature branches with PRs. CI runs on
  push to `main` and on PRs.
- **Release:** manual, per `agents/skills/release-check/SKILL.md`. `npm version
  <patch|minor>` → `npm publish` (gated by `prepublishOnly: npm test && npm run
  build`) → `git push --follow-tags`. Automation is roadmap Phase 4.
- **Published contents:** `dist`, `src`, `README.md`, `LICENSE`.

## What is intentionally NOT here

- **No test framework dependency** — `node --test` is built in and sufficient.
- **No runtime dependency beyond commander + yaml.** A third one needs a reason.
- **No daemon, no watch mode.** agnes writes files and exits. Symlink mode means
  skill edits propagate with no re-sync.
- **No network calls at runtime.** agnes never fetches; catalogs and installers
  are someone else's job (see mission non-goals).
- **No linter yet** — deliberate deferral, not an oversight. Roadmap Phase 5.
- **No `test/**` subdirectories.** Test globs must stay single-level: `**` relies
  on zsh globstar and silently matches nothing under bash.
