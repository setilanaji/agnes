#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { runInit } from "./commands/init.js";
import { runSync } from "./commands/sync.js";
import { runValidate } from "./commands/validate.js";
import { runStatus } from "./commands/status.js";
import { runSkillNew, runSkillList } from "./commands/skill.js";
import { runImport, printImportSources } from "./commands/import.js";
import { runAdaptersList } from "./commands/adapters.js";
import {
  runMcpSync,
  runMcpStatus,
  runMcpEnable,
} from "./commands/mcp.js";
import { listAgents } from "./core/agents.js";

/** Read the real version from package.json so `agnes --version` cannot drift. */
function packageVersion(): string {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const pkg = JSON.parse(
      fs.readFileSync(path.join(here, "..", "package.json"), "utf8"),
    ) as { version?: string };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

const program = new Command();

program
  .name("agnes")
  .description(
    "Vendor-agnostic agent config: one core (AGENTS.md + skills + MCP), adapters for Claude, Codex, Cursor, Grok, Gemini, …",
  )
  .version(packageVersion());

program
  .command("init")
  .description("Scaffold core layout (agents/skills, AGENTS.md, agnes.yaml) and sync adapters")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .option(
    "-a, --adapter <ids...>",
    "adapter ids to enable (default: universal claude-code codex cursor grok gemini-cli)",
  )
  .option(
    "-m, --method <method>",
    "symlink | copy (default: symlink, or copy on Windows)",
  )
  .option("-f, --force", "overwrite conflicting adapter targets", false)
  .option("--no-example-skill", "skip hello-agnes example skill")
  .option("--skip-sync", "only write core files, do not sync", false)
  .option("-n, --dry-run", "print what init would write, change nothing", false)
  .action((opts) => {
    runInit({
      cwd: opts.cwd,
      adapters: opts.adapter,
      // Undefined lets runInit pick the platform default.
      method: opts.method === "copy" ? "copy" : opts.method === "symlink" ? "symlink" : undefined,
      force: opts.force,
      exampleSkill: opts.exampleSkill,
      skipSync: opts.skipSync,
      dryRun: opts.dryRun,
    });
  });

program
  .command("sync")
  .description("Project core skills + shells into vendor paths")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .option("-a, --adapter <ids...>", "override adapters for this run")
  .option("-m, --method <method>", "symlink | copy")
  .option("-f, --force", "replace non-empty vendor skill dirs", false)
  .option("-g, --global", "also link into user-global skill dirs (~/…/skills)", false)
  .option("--mcp", "force MCP catalog projection on for this run")
  .option("--no-mcp", "skip MCP projection even if mcp.sync is true")
  .option("-n, --dry-run", "print actions only", false)
  .action((opts) => {
    runSync({
      cwd: opts.cwd,
      adapters: opts.adapter,
      method: opts.method === "copy" || opts.method === "symlink" ? opts.method : undefined,
      force: opts.force,
      global: opts.global,
      dryRun: opts.dryRun,
      mcp: opts.mcp === true,
      noMcp: opts.noMcp === true || opts.mcp === false,
    });
  });

program
  .command("validate")
  .description("Validate core skills against Agent Skills (agentskills.io) rules")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .option("--strict", "fail on warnings too", false)
  .option("--json", "machine-readable output on stdout (for CI)", false)
  .action((opts) => {
    runValidate({ cwd: opts.cwd, strict: opts.strict, json: opts.json });
  });

program
  .command("status")
  .description("Show core vs adapter wiring")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .option("-g, --global", "also show user-global skill paths", false)
  .action((opts) => {
    runStatus({ cwd: opts.cwd, global: opts.global });
  });

const skill = program.command("skill").description("Manage portable skills in the core");

skill
  .command("new")
  .description("Create a new skill package under agents/skills")
  .argument("<name>", "skill name (lowercase, hyphens)")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .option("-d, --description <text>", "frontmatter description")
  .option("--scripts", "create scripts/ folder", false)
  .option("--references", "create references/ folder", false)
  .action((name, opts) => {
    runSkillNew({
      cwd: opts.cwd,
      name,
      description: opts.description,
      scripts: opts.scripts,
      references: opts.references,
    });
  });

skill
  .command("list")
  .description("List core skills")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .action((opts) => {
    runSkillList({ cwd: opts.cwd });
  });

program
  .command("import")
  .description("Import skills from a vendor path into the core")
  .argument("[from]", "adapter id (e.g. claude-code) or path")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .option("-f, --force", "overwrite existing core skills", false)
  .option("-n, --dry-run", "print actions only", false)
  .option("--list-sources", "list known import sources", false)
  .action((from, opts) => {
    if (opts.listSources || !from) {
      printImportSources();
      if (!from && !opts.listSources) {
        console.log("\nUsage: agnes import <adapter-id|path>");
      }
      return;
    }
    runImport({
      cwd: opts.cwd,
      from,
      force: opts.force,
      dryRun: opts.dryRun,
    });
  });

program
  .command("adapters")
  .description("List known vendor adapters and skill paths")
  .action(() => {
    runAdaptersList();
  });

const mcp = program
  .command("mcp")
  .description("Project agents/mcp.json into vendor MCP configs");

mcp
  .command("sync")
  .description("Write .mcp.json, .cursor/mcp.json, .vscode/mcp.json, .grok/config.toml, Codex fragment")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .option("-n, --dry-run", "print actions only", false)
  .option(
    "-t, --target <ids...>",
    "subset: mcp-json cursor vscode grok codex-fragment",
  )
  .option("--strict-secrets", "fail if secret-like values found in catalog", false)
  .action((opts) => {
    runMcpSync({
      cwd: opts.cwd,
      dryRun: opts.dryRun,
      targets: opts.target,
      strictSecrets: opts.strictSecrets,
    });
  });

mcp
  .command("status")
  .description("Show MCP catalog and projected targets")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .action((opts) => {
    runMcpStatus({ cwd: opts.cwd });
  });

mcp
  .command("enable")
  .description("Set mcp.sync: true in agnes.yaml")
  .option("-C, --cwd <path>", "project directory", process.cwd())
  .action((opts) => {
    runMcpEnable({ cwd: opts.cwd });
  });

// Friendly default
program
  .command("agents", { hidden: true })
  .action(() => {
    for (const a of listAgents()) {
      console.log(a.id);
    }
  });

program.parse();
