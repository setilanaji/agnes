import fs from "node:fs";
import path from "node:path";
import { loadConfig, coreSkillsDir } from "../core/config.js";
import { resolveAgent, listAgents } from "../core/agents.js";
import { copyDir, relDisplay } from "../core/link.js";
import { discoverSkills } from "../core/skills.js";

export interface ImportOptions {
  cwd?: string;
  from: string;
  force?: boolean;
  dryRun?: boolean;
}

/**
 * Import skills from a vendor path (or any directory of skill packages) into core.
 */
export function runImport(opts: ImportOptions): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config } = loadConfig(cwd);
  const skillsRoot = coreSkillsDir(cwd, config);

  const sourceRoot = resolveImportSource(cwd, opts.from);
  if (!fs.existsSync(sourceRoot)) {
    console.error(`Source not found: ${sourceRoot}`);
    process.exitCode = 1;
    return;
  }

  // If source is a symlink into core, nothing to do
  try {
    const st = fs.lstatSync(sourceRoot);
    if (st.isSymbolicLink()) {
      const resolved = path.resolve(path.dirname(sourceRoot), fs.readlinkSync(sourceRoot));
      if (resolved === path.resolve(skillsRoot)) {
        console.log("Source already points at core skills — nothing to import.");
        return;
      }
    }
  } catch {
    // continue
  }

  const incoming = discoverSkills(sourceRoot);
  if (incoming.length === 0) {
    // Maybe they pointed at a single skill dir
    const single = path.join(sourceRoot, "SKILL.md");
    if (fs.existsSync(single)) {
      importOne(sourceRoot, skillsRoot, path.basename(sourceRoot), opts);
      return;
    }
    console.error(`No SKILL.md packages found under ${sourceRoot}`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `agnes import  from ${relDisplay(cwd, sourceRoot)} → ${relDisplay(cwd, skillsRoot)}`,
  );

  let n = 0;
  for (const skill of incoming) {
    const dest = path.join(skillsRoot, skill.name);
    if (fs.existsSync(dest) && !opts.force) {
      console.log(`  · skip ${skill.name} (exists, use --force)`);
      continue;
    }
    if (opts.dryRun) {
      console.log(`  would import ${skill.name}`);
      n++;
      continue;
    }
    if (fs.existsSync(dest)) {
      fs.rmSync(dest, { recursive: true, force: true });
    }
    fs.mkdirSync(skillsRoot, { recursive: true });
    copyDir(skill.dir, dest);
    console.log(`  ✓ imported ${skill.name}`);
    n++;
  }

  console.log(`\nimported ${n} skill(s). Run: agnes validate && agnes sync`);
}

function importOne(
  sourceDir: string,
  skillsRoot: string,
  name: string,
  opts: ImportOptions,
): void {
  const dest = path.join(skillsRoot, name);
  if (fs.existsSync(dest) && !opts.force) {
    console.error(`Skill ${name} already exists (use --force)`);
    process.exitCode = 1;
    return;
  }
  if (opts.dryRun) {
    console.log(`would import single skill ${name}`);
    return;
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(skillsRoot, { recursive: true });
  copyDir(sourceDir, dest);
  console.log(`✓ imported ${name}`);
}

function resolveImportSource(cwd: string, from: string): string {
  // Adapter id?
  try {
    const agent = resolveAgent(from);
    return path.resolve(cwd, agent.projectSkills);
  } catch {
    // path
  }
  if (from === "claude") return path.resolve(cwd, ".claude/skills");
  return path.resolve(cwd, from);
}

export function printImportSources(): void {
  console.log("Import sources (adapter id or path):\n");
  for (const a of listAgents()) {
    console.log(`  ${a.id.padEnd(16)} → ${a.projectSkills}`);
  }
  console.log("\n  Or any path containing skill folders with SKILL.md");
}
