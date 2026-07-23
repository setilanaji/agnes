# Mission

## One-line mission

**<TBD: one-line mission — a single declarative sentence that answers "what does
this product do and for whom?". Keep it short enough to fit on a sticker. The
README's current framing, "vendor-agnostic agent configuration for the AI coding
era", is a category, not a mission — say what it does for the person using it.>**

## Why we exist

Every AI coding tool wants its configuration in a different place. Claude Code
reads `CLAUDE.md` and `.claude/skills`. Cursor reads `AGENTS.md` and
`.cursor/skills`. Codex and Gemini CLI converge on `.agents/skills`. Grok wants
`.grok/`. MCP server definitions are the same idea expressed in four
incompatible file formats. A developer using three of these tools maintains
three copies of the same intent and keeps them in sync by hand, badly.

The open standards exist — [agents.md](https://agents.md),
[Agent Skills](https://agentskills.io), [MCP](https://modelcontextprotocol.io) —
but nothing owns the projection from one canonical source into the many
discovery paths vendors actually read. agnes is that projector: core is the
single source of truth, and every vendor tree is a disposable artifact
regenerated from it.

<TBD: 1 more paragraph. What makes this urgent *now* rather than in two years?
Is the bet that vendor count keeps growing, that the standards consolidate, or
that neither happens and the fragmentation is permanent? The answer shapes
whether agnes is scaffolding or infrastructure.>

## Who we serve

**Primary user:** the solo developer or small team personally juggling several
AI coding tools across their own projects — someone who has Claude Code and
Cursor open on the same repo and is tired of copy-pasting the same guidance
into both.

Everything else — platform teams standardizing across an org, OSS maintainers
shipping config to contributors — is **secondary**. When a design tradeoff pits
solo-developer ergonomics against any other persona, the solo developer wins.

### What "solo dev / small team" implies for design

- **One command must produce a working state.** `agnes init` in an existing
  project has to leave it usable without reading docs first. Ceremony that
  assumes a platform team behind it is the wrong shape.
- **Sane defaults over configuration.** The default adapter list and
  `method: symlink` should be right for most people. `agnes.yaml` exists for
  the minority who need to deviate, not as a required first step.
- **Never destroy hand-written config.** This user runs agnes inside projects
  that already contain a `.claude/` or `.cursor/` directory they authored by
  hand. Overwriting that is the one unrecoverable failure. See *Top constraint*.
- **Readable output, no daemon, no state.** Every command prints what it did in
  plain text and exits. Nothing runs in the background; nothing to debug when
  it misbehaves.
- **Uninstalling must be trivial.** Delete the vendor trees and keep `agents/`.
  A user who stops using agnes still has readable, portable config.

## Top constraint: never clobber user data

agnes writes into directories the user may already own and may have authored by
hand. This is the constraint that arbitrates ties:

- Destructive operations are opt-in (`--force`), never the default.
- Every command that writes should be previewable before it writes.
- Refusing to act is a valid outcome. A skipped target with a clear message
  beats a silently replaced one.
- Secrets never land in a synced artifact. The catalog holds `${ENV}`
  placeholders; secret-shaped literals are warned on and can be made fatal
  with `--strict-secrets`.

## Non-goals

The following are explicitly **not** part of this product's mission and should
be pushed back on:

- **Being a skill catalog or registry.** `npx skills` and similar installers own
  discovery and installation. agnes owns the projection from core to vendor
  paths, and imports what those installers drop.
- **Authoring skill content.** agnes scaffolds and validates the container; the
  content is the user's.
- **Model or prompt policy.** Model choice is runtime policy, never encoded in a
  skill. (README design rule 3.)
- **Runtime integration with any agent.** agnes writes files and exits. It does
  not proxy, wrap, or intermediate an agent's execution.
- **Vendor-specific feature parity.** agnes projects the portable subset. A
  vendor-only feature with no cross-tool analogue is out of scope.
- <TBD: is a hosted/team-sync component ever in scope, or is file-on-disk
  permanent? Answering "never" here is a legitimate and clarifying choice.>

## Success looks like

- A developer runs `agnes init` in an existing project and every tool they use
  picks up the same guidance, with nothing hand-edited afterward.
- Adding support for a new vendor is a single entry in the adapter registry,
  contributed by someone who has never read the rest of the codebase.
- <TBD: an adoption signal you'd actually accept as evidence — weekly npm
  downloads, repos with a committed `agnes.yaml`, or external adapter PRs. Pick
  one you can measure and would change course over.>
- <TBD: the negative criterion — what would tell you agnes should *stop*? E.g.
  "the standards converge to one path and the projection layer is dead weight".>
