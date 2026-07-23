/**
 * Vendor agent registry — project + global skill paths.
 * Paths align with the Agent Skills ecosystem (agentskills.io / skills.sh).
 */

export type LinkMethod = "symlink" | "copy";

export interface AgentAdapter {
  /** CLI / config id, e.g. claude-code */
  id: string;
  /** Human label */
  name: string;
  /** Relative project skill root (repo-local) */
  projectSkills: string;
  /** Absolute-style home path segments under os.homedir() */
  globalSkills: string | null;
  /**
   * Thin instruction shell file at project root.
   * Only emitted when the vendor does not natively prefer AGENTS.md alone.
   */
  shellFile?: string;
  /** Whether this vendor natively reads AGENTS.md */
  readsAgentsMd: boolean;
  /** Notes for status / docs */
  notes?: string;
}

export const AGENTS: Record<string, AgentAdapter> = {
  "claude-code": {
    id: "claude-code",
    name: "Claude Code",
    projectSkills: ".claude/skills",
    globalSkills: ".claude/skills",
    shellFile: "CLAUDE.md",
    readsAgentsMd: false,
    notes: "Reads CLAUDE.md; skills under .claude/skills",
  },
  codex: {
    id: "codex",
    name: "OpenAI Codex",
    projectSkills: ".agents/skills",
    globalSkills: ".codex/skills",
    readsAgentsMd: true,
    notes: "Reads AGENTS.md; project skills often under .agents/skills",
  },
  cursor: {
    id: "cursor",
    name: "Cursor",
    projectSkills: ".cursor/skills",
    globalSkills: ".cursor/skills",
    readsAgentsMd: true,
    notes: "AGENTS.md + .cursor/skills (also accepts .agents/skills in some setups)",
  },
  "gemini-cli": {
    id: "gemini-cli",
    name: "Gemini CLI",
    projectSkills: ".agents/skills",
    globalSkills: ".gemini/skills",
    shellFile: "GEMINI.md",
    readsAgentsMd: true,
    notes: "GEMINI.md shell optional; skills under .agents/skills or ~/.gemini/skills",
  },
  grok: {
    id: "grok",
    name: "Grok / xAI",
    projectSkills: ".grok/skills",
    globalSkills: ".grok/skills",
    readsAgentsMd: true,
    notes: "Project skills under .grok/skills",
  },
  opencode: {
    id: "opencode",
    name: "OpenCode",
    projectSkills: ".agents/skills",
    globalSkills: ".config/opencode/skills",
    readsAgentsMd: true,
  },
  "github-copilot": {
    id: "github-copilot",
    name: "GitHub Copilot",
    projectSkills: ".agents/skills",
    globalSkills: ".copilot/skills",
    readsAgentsMd: true,
  },
  windsurf: {
    id: "windsurf",
    name: "Windsurf",
    projectSkills: ".windsurf/skills",
    globalSkills: ".codeium/windsurf/skills",
    readsAgentsMd: true,
  },
  amp: {
    id: "amp",
    name: "Amp",
    projectSkills: ".agents/skills",
    globalSkills: ".config/agents/skills",
    readsAgentsMd: true,
  },
  goose: {
    id: "goose",
    name: "Goose",
    projectSkills: ".goose/skills",
    globalSkills: ".config/goose/skills",
    readsAgentsMd: true,
  },
  roo: {
    id: "roo",
    name: "Roo Code",
    projectSkills: ".roo/skills",
    globalSkills: ".roo/skills",
    readsAgentsMd: true,
  },
  continue: {
    id: "continue",
    name: "Continue",
    projectSkills: ".continue/skills",
    globalSkills: ".continue/skills",
    readsAgentsMd: true,
  },
  /** Shared / universal path used by several tools */
  universal: {
    id: "universal",
    name: "Universal (.agents)",
    projectSkills: ".agents/skills",
    globalSkills: ".agents/skills",
    readsAgentsMd: true,
    notes: "Canonical cross-tool project path; many agents read this",
  },
};

/** Default set for new projects — covers common poly-agent setups */
export const DEFAULT_ADAPTERS = [
  "universal",
  "claude-code",
  "codex",
  "cursor",
  "grok",
  "gemini-cli",
] as const;

export function resolveAgent(id: string): AgentAdapter {
  const agent = AGENTS[id];
  if (!agent) {
    const known = Object.keys(AGENTS).sort().join(", ");
    throw new Error(`Unknown adapter "${id}". Known: ${known}`);
  }
  return agent;
}

export function listAgents(): AgentAdapter[] {
  return Object.values(AGENTS).sort((a, b) => a.id.localeCompare(b.id));
}
