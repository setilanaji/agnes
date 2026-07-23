import path from "node:path";
import os from "node:os";
import {
  loadConfig,
  coreSkillsDir,
  coreAgentsMd,
} from "../core/config.js";
import { resolveAgent } from "../core/agents.js";
import { materializeDir, relDisplay } from "../core/link.js";
import {
  claudeShellContent,
  geminiShellContent,
  ensureAgentsMd,
  writeShellFile,
} from "../core/shells.js";
import { discoverSkills } from "../core/skills.js";
import { printMcpSyncReport, syncMcp } from "../core/mcp.js";

export interface SyncOptions {
  cwd?: string;
  force?: boolean;
  adapters?: string[];
  method?: "symlink" | "copy";
  dryRun?: boolean;
  global?: boolean;
  /** Override config.mcp.sync for this run */
  mcp?: boolean;
  noMcp?: boolean;
}

export function runSync(opts: SyncOptions = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config, path: configPath } = loadConfig(cwd);

  if (opts.adapters?.length) {
    config.adapters = opts.adapters;
  }
  if (opts.method) {
    config.method = opts.method;
  }

  const skillsRoot = coreSkillsDir(cwd, config);
  const skills = discoverSkills(skillsRoot);
  const doMcp = opts.noMcp ? false : opts.mcp === true ? true : config.mcp.sync;

  console.log(
    `agnes sync  core=${relDisplay(cwd, skillsRoot)}  method=${config.method}  skills=${skills.length}${opts.global ? "  +global" : ""}${doMcp ? "  +mcp" : ""}`,
  );
  if (configPath) {
    console.log(`  config: ${relDisplay(cwd, configPath)}`);
  } else {
    console.log(`  config: (defaults — run agnes init for agnes.yaml)`);
  }

  if (skills.length === 0) {
    console.warn(
      `  warning: no skills found under ${relDisplay(cwd, skillsRoot)} (each skill needs SKILL.md)`,
    );
  }

  // A dry run must not write. ensureAgentsMd creates AGENTS.md when missing.
  if (!opts.dryRun) {
    ensureAgentsMd(cwd, config);
  }

  const agentsMdRel = config.core.agentsMd;
  const skillsRel = config.core.skills;
  let ok = 0;
  let fail = 0;

  // Deduplicate project skill targets (codex + universal often share .agents/skills)
  const seenTargets = new Set<string>();
  const seenGlobal = new Set<string>();

  for (const id of config.adapters) {
    let agent;
    try {
      agent = resolveAgent(id);
    } catch (e) {
      console.error(`  ✗ ${id}: ${e instanceof Error ? e.message : e}`);
      fail++;
      continue;
    }

    const projectTarget = path.resolve(cwd, agent.projectSkills);
    const key = projectTarget;
    if (seenTargets.has(key)) {
      console.log(
        `  · ${agent.id}: skip duplicate target ${relDisplay(cwd, projectTarget)}`,
      );
    } else {
      seenTargets.add(key);

      if (opts.dryRun) {
        console.log(
          `  would ${config.method} → ${relDisplay(cwd, projectTarget)}  (${agent.name})`,
        );
      } else {
        const result = materializeDir(skillsRoot, projectTarget, config.method, {
          force: opts.force,
        });
        if (result.ok) {
          ok++;
          const tag =
            result.method === "exists"
              ? "ok"
              : result.method === "symlink"
                ? "link"
                : result.method === "copy"
                  ? "copy"
                  : result.method;
          console.log(
            `  ✓ ${agent.id.padEnd(16)} ${tag.padEnd(7)} ${relDisplay(cwd, projectTarget)}${result.message ? `  (${result.message})` : ""}`,
          );
        } else {
          fail++;
          console.error(
            `  ✗ ${agent.id.padEnd(16)} ${relDisplay(cwd, projectTarget)}  — ${result.message}`,
          );
        }
      }
    }

    if (opts.global && agent.globalSkills) {
      const globalTarget = path.join(os.homedir(), agent.globalSkills);
      if (seenGlobal.has(globalTarget)) {
        console.log(`  · ${agent.id}: skip duplicate global ${globalTarget}`);
        continue;
      }
      seenGlobal.add(globalTarget);

      if (opts.dryRun) {
        console.log(`  would ${config.method} (global) → ${globalTarget}`);
      } else {
        const g = materializeDir(skillsRoot, globalTarget, config.method, {
          force: opts.force,
        });
        if (g.ok) {
          ok++;
          console.log(
            `  ✓ ${agent.id.padEnd(16)} global  ${g.method.padEnd(7)} ${globalTarget}${g.message ? `  (${g.message})` : ""}`,
          );
        } else {
          fail++;
          console.error(`  ✗ ${agent.id} (global) — ${g.message}`);
        }
      }
    }
  }

  // Shells
  if (!opts.dryRun) {
    if (config.shells.claude) {
      const shell = writeShellFile(
        path.join(cwd, "CLAUDE.md"),
        claudeShellContent(agentsMdRel, skillsRel),
        { force: opts.force },
      );
      console.log(
        `  ${shell.written ? "✓" : "·"} shell CLAUDE.md (${shell.action})`,
      );
    }
    if (config.shells.gemini) {
      const shell = writeShellFile(
        path.join(cwd, "GEMINI.md"),
        geminiShellContent(agentsMdRel, skillsRel),
        { force: opts.force },
      );
      console.log(
        `  ${shell.written ? "✓" : "·"} shell GEMINI.md (${shell.action})`,
      );
    }
  } else if (config.shells.claude || config.shells.gemini) {
    if (config.shells.claude) console.log("  would update shell CLAUDE.md");
    if (config.shells.gemini) console.log("  would update shell GEMINI.md");
  }

  // MCP projection
  if (doMcp) {
    console.log("");
    try {
      const { results, secrets } = syncMcp({
        cwd,
        config,
        dryRun: opts.dryRun,
      });
      printMcpSyncReport(cwd, results, secrets);
      for (const r of results) {
        if (!r.ok) fail++;
        else if (r.action !== "skip" && r.action !== "dry-run") ok++;
      }
    } catch (e) {
      fail++;
      console.error(`  ✗ mcp: ${e instanceof Error ? e.message : e}`);
    }
  }

  // Remind about AGENTS.md
  const agentsPath = coreAgentsMd(cwd, config);
  console.log(
    `  · ambient ${relDisplay(cwd, agentsPath)} (read natively by Codex/Cursor/OpenCode/…)`,
  );

  console.log("");
  if (fail > 0) {
    console.error(`sync finished with ${fail} error(s), ${ok} ok`);
    process.exitCode = 1;
  } else {
    console.log(`sync complete (${ok} adapter target(s))`);
  }
}
