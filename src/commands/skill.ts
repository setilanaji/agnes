import path from "node:path";
import { loadConfig, coreSkillsDir } from "../core/config.js";
import { createSkillDir, discoverSkills } from "../core/skills.js";
import { relDisplay } from "../core/link.js";

export interface SkillNewOptions {
  cwd?: string;
  name: string;
  description?: string;
  scripts?: boolean;
  references?: boolean;
}

export function runSkillNew(opts: SkillNewOptions): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config } = loadConfig(cwd);
  const skillsRoot = coreSkillsDir(cwd, config);

  const description =
    opts.description ??
    `TODO: describe what ${opts.name} does and when to use it. Include trigger keywords.`;

  const dir = createSkillDir(skillsRoot, opts.name, description, {
    withScripts: opts.scripts,
    withReferences: opts.references,
  });

  console.log(`✓ created skill ${relDisplay(cwd, dir)}`);
  console.log(`  edit ${relDisplay(cwd, path.join(dir, "SKILL.md"))}`);
  console.log(`  then: agnes validate && agnes sync`);
}

export function runSkillList(opts: { cwd?: string } = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config } = loadConfig(cwd);
  const skillsRoot = coreSkillsDir(cwd, config);
  const skills = discoverSkills(skillsRoot);

  if (skills.length === 0) {
    console.log(`No skills in ${relDisplay(cwd, skillsRoot)}`);
    return;
  }

  for (const s of skills) {
    const desc = String(s.frontmatter.description ?? "").replace(/\s+/g, " ");
    console.log(`${s.name}`);
    if (desc) console.log(`  ${desc.slice(0, 100)}${desc.length > 100 ? "…" : ""}`);
  }
}
