import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { DEFAULT_ADAPTERS, type LinkMethod } from "./agents.js";

export const CONFIG_NAMES = ["agnes.yaml", "agnes.yml", ".agnes.yaml"] as const;

export interface AgnesConfig {
  /** Schema version */
  version: 1;
  core: {
    /** Directory of skill packages (each with SKILL.md) */
    skills: string;
    /** Ambient project guidance */
    agentsMd: string;
    /** Optional MCP catalog (no secrets) */
    mcp: string;
  };
  /** Adapter ids to sync into */
  adapters: string[];
  /** How to materialize skills into vendor paths */
  method: LinkMethod;
  shells: {
    /** Emit thin CLAUDE.md that points at AGENTS.md */
    claude: boolean;
    /** Emit thin GEMINI.md that points at AGENTS.md */
    gemini: boolean;
  };
  mcp: {
    /**
     * When true, `agnes sync` also projects agents/mcp.json into vendor MCP paths.
     * Use `agnes mcp sync` to run MCP projection alone.
     */
    sync: boolean;
    /**
     * Which vendor MCP files to write.
     * mcp-json=.mcp.json · cursor=.cursor/mcp.json · vscode=.vscode/mcp.json
     * grok=.grok/config.toml · codex-fragment=agents/mcp.codex.toml
     */
    targets: Array<
      "mcp-json" | "cursor" | "vscode" | "grok" | "codex-fragment"
    >;
  };
}

export const DEFAULT_CONFIG: AgnesConfig = {
  version: 1,
  core: {
    skills: "agents/skills",
    agentsMd: "AGENTS.md",
    mcp: "agents/mcp.json",
  },
  adapters: [...DEFAULT_ADAPTERS],
  method: "symlink",
  shells: {
    claude: true,
    gemini: false,
  },
  mcp: {
    sync: true,
    targets: ["mcp-json", "cursor", "vscode", "grok", "codex-fragment"],
  },
};

export function findConfigPath(cwd: string): string | null {
  for (const name of CONFIG_NAMES) {
    const p = path.join(cwd, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function loadConfig(cwd: string): { config: AgnesConfig; path: string | null } {
  const configPath = findConfigPath(cwd);
  if (!configPath) {
    return { config: structuredClone(DEFAULT_CONFIG), path: null };
  }
  const raw = fs.readFileSync(configPath, "utf8");
  const parsed = parseYaml(raw) as Partial<AgnesConfig> | null;
  const config = mergeConfig(DEFAULT_CONFIG, parsed ?? {});
  return { config, path: configPath };
}

export function mergeConfig(
  base: AgnesConfig,
  partial: Partial<AgnesConfig>,
): AgnesConfig {
  return {
    version: 1,
    core: {
      ...base.core,
      ...(partial.core ?? {}),
    },
    adapters: partial.adapters ?? base.adapters,
    method: partial.method ?? base.method,
    shells: {
      ...base.shells,
      ...(partial.shells ?? {}),
    },
    mcp: {
      ...base.mcp,
      ...(partial.mcp ?? {}),
      targets:
        partial.mcp?.targets ??
        base.mcp.targets ??
        DEFAULT_CONFIG.mcp.targets,
    },
  };
}

export function writeConfig(cwd: string, config: AgnesConfig, filename = "agnes.yaml"): string {
  const outPath = path.join(cwd, filename);
  const doc = `# agnes — vendor-agnostic agent config
# Core is the only source of truth. Run \`agnes sync\` to project into vendor paths.
# Spec: https://agents.md · https://agentskills.io · https://modelcontextprotocol.io

${stringifyYaml(config)}`;
  fs.writeFileSync(outPath, doc, "utf8");
  return outPath;
}

export function coreSkillsDir(cwd: string, config: AgnesConfig): string {
  return path.resolve(cwd, config.core.skills);
}

export function coreAgentsMd(cwd: string, config: AgnesConfig): string {
  return path.resolve(cwd, config.core.agentsMd);
}

export function coreMcpPath(cwd: string, config: AgnesConfig): string {
  return path.resolve(cwd, config.core.mcp);
}
