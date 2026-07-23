import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  loadConfig,
  coreSkillsDir,
  coreAgentsMd,
  coreMcpPath,
} from "../core/config.js";
import { resolveAgent } from "../core/agents.js";
import { discoverSkills } from "../core/skills.js";
import { relDisplay } from "../core/link.js";
import {
  DEFAULT_MCP_TARGETS,
  loadMcpCatalog,
  scanSecrets,
  serverCount,
  type McpTargetId,
} from "../core/mcp.js";

export interface StatusOptions {
  cwd?: string;
  global?: boolean;
}

export function runStatus(opts: StatusOptions = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config, path: configPath } = loadConfig(cwd);
  const skillsRoot = coreSkillsDir(cwd, config);
  const skills = discoverSkills(skillsRoot);
  const agentsMd = coreAgentsMd(cwd, config);
  const mcpPath = coreMcpPath(cwd, config);

  console.log("agnes status\n");
  console.log("Core (source of truth)");
  console.log(
    `  config:    ${configPath ? relDisplay(cwd, configPath) : "(defaults)"}`,
  );
  console.log(
    `  AGENTS.md: ${existsLabel(agentsMd)}  ${relDisplay(cwd, agentsMd)}`,
  );
  console.log(
    `  skills:    ${skills.length} package(s)  ${relDisplay(cwd, skillsRoot)}`,
  );
  console.log(
    `  mcp:       ${existsLabel(mcpPath)}  ${relDisplay(cwd, mcpPath)}  (sync=${config.mcp.sync ? "on" : "off"})`,
  );
  console.log(`  method:    ${config.method}`);
  console.log("");

  if (skills.length) {
    console.log("Skills");
    for (const s of skills) {
      const bad = s.issues.some((i) => i.level === "error");
      console.log(`  ${bad ? "✗" : "✓"} ${s.name}`);
    }
    console.log("");
  }

  console.log("Skill adapters (project)");
  const seen = new Set<string>();
  for (const id of config.adapters) {
    let agent;
    try {
      agent = resolveAgent(id);
    } catch {
      console.log(`  ✗ ${id}  (unknown)`);
      continue;
    }
    const target = path.resolve(cwd, agent.projectSkills);
    if (seen.has(target)) {
      console.log(
        `  · ${id.padEnd(16)} same as above → ${relDisplay(cwd, target)}`,
      );
      continue;
    }
    seen.add(target);
    console.log(
      `  ${adapterState(target, skillsRoot)} ${id.padEnd(16)} ${relDisplay(cwd, target)}  [${agent.name}]`,
    );
  }

  if (opts.global) {
    console.log("\nSkill adapters (global ~)");
    const seenG = new Set<string>();
    for (const id of config.adapters) {
      let agent;
      try {
        agent = resolveAgent(id);
      } catch {
        continue;
      }
      if (!agent.globalSkills) {
        console.log(`  · ${id.padEnd(16)} (no global path)`);
        continue;
      }
      const target = path.join(os.homedir(), agent.globalSkills);
      if (seenG.has(target)) {
        console.log(`  · ${id.padEnd(16)} same as above → ${target}`);
        continue;
      }
      seenG.add(target);
      console.log(
        `  ${adapterState(target, skillsRoot)} ${id.padEnd(16)} ${target}`,
      );
    }
  }

  console.log("");
  console.log("Shells");
  for (const f of ["CLAUDE.md", "GEMINI.md"]) {
    const p = path.join(cwd, f);
    console.log(`  ${existsLabel(p)} ${f}`);
  }

  console.log("\nMCP projections");
  try {
    const catalog = loadMcpCatalog(mcpPath);
    console.log(`  catalog servers: ${serverCount(catalog)}`);
    const secrets = scanSecrets(catalog);
    if (secrets.length) {
      console.log(`  ⚠ secret-like values: ${secrets.length} (prefer \${ENV})`);
    }
  } catch (e) {
    console.log(`  catalog: error — ${e instanceof Error ? e.message : e}`);
  }

  const targets = config.mcp.targets ?? DEFAULT_MCP_TARGETS;
  for (const id of targets) {
    const p = mcpTargetPath(cwd, id);
    console.log(`  ${existsLabel(p)} ${id.padEnd(16)} ${relDisplay(cwd, p)}`);
  }

  if (!opts.global) {
    console.log("\nTip: agnes status --global  ·  agnes mcp status");
  }
}

function mcpTargetPath(cwd: string, id: McpTargetId): string {
  switch (id) {
    case "mcp-json":
      return path.join(cwd, ".mcp.json");
    case "cursor":
      return path.join(cwd, ".cursor", "mcp.json");
    case "vscode":
      return path.join(cwd, ".vscode", "mcp.json");
    case "grok":
      return path.join(cwd, ".grok", "config.toml");
    case "codex-fragment":
      return path.join(cwd, "agents", "mcp.codex.toml");
  }
}

function existsLabel(p: string): string {
  return fs.existsSync(p) ? "✓" : "· missing";
}

function adapterState(target: string, skillsRoot: string): string {
  try {
    const st = fs.lstatSync(target);
    if (st.isSymbolicLink()) {
      const link = fs.readlinkSync(target);
      const resolved = path.resolve(path.dirname(target), link);
      if (resolved === path.resolve(skillsRoot)) return "✓ link ";
      return "! stale";
    }
    if (st.isDirectory()) {
      const managed = fs.existsSync(path.join(target, ".agnes-managed"));
      return managed ? "✓ copy " : "? dir  ";
    }
    return "?      ";
  } catch {
    return "· none ";
  }
}
