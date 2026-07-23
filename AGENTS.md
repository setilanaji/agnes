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
- Typecheck: `npm run typecheck`
- Run the CLI from source: `npm run dev -- <command>`
- Run the built CLI: `node dist/cli.js <command>`

## Layout

| Path | Role |
|------|------|
| `src/cli.ts` | commander wiring — one subcommand per file in `src/commands/` |
| `src/commands/**` | user-facing command implementations |
| `src/core/**` | primitives: adapter registry, linking, frontmatter, MCP projection |
| `src/core/agents.ts` | the vendor adapter registry — add new vendors here |
| `src/core/mcp.ts` | per-vendor MCP format translation and secret scanning |
| `test/**` | `node --test` suites, flat (no subdirectories — see below) |

## Conventions

- ESM only (`"type": "module"`). Use `.js` extensions in relative imports — `NodeNext` resolution requires it.
- Node >= 20. Do not use APIs newer than Node 20 without bumping `engines`.
- Keep runtime dependencies minimal. Currently only `commander` and `yaml`; adding one is a deliberate decision, not a convenience.
- Commands print human-readable status lines and set `process.exitCode` rather than throwing to top level.
- Prefer small, focused changes. Match existing style in the touched files.
- Do not commit secrets.

## Gotchas

- **Test globs must stay single-level.** `test/**/*.test.ts` relies on zsh globstar; under bash (CI) it collapses to `test/*/*.test.ts`, matches nothing, and the suite silently does not run. Tests live flat in `test/`.
- **Vendor directories are generated.** Never hand-edit `.claude/skills`, `.cursor/skills`, `.agents/skills`, `.grok/`, `.mcp.json`, or `.vscode/mcp.json`. Edit core and run `agnes sync`. To pull in a skill a third-party installer dropped into a vendor path, use `agnes import <vendor>`.
- **`dist/` is gitignored but published.** `files` in package.json ships `dist` and `src`; source maps need `src` present to resolve.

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
