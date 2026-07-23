import path from "node:path";
import { loadConfig, coreSkillsDir } from "../core/config.js";
import { discoverSkills } from "../core/skills.js";
import { relDisplay } from "../core/link.js";

export interface ValidateOptions {
  cwd?: string;
  strict?: boolean;
}

export function runValidate(opts: ValidateOptions = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config } = loadConfig(cwd);
  const skillsRoot = coreSkillsDir(cwd, config);
  const skills = discoverSkills(skillsRoot);

  console.log(
    `agnes validate  ${relDisplay(cwd, skillsRoot)}  (${skills.length} skill(s))`,
  );
  console.log("  rules: agentskills.io (name, description, dir match)\n");

  if (skills.length === 0) {
    console.warn("No skills found.");
    process.exitCode = opts.strict ? 1 : 0;
    return;
  }

  let errors = 0;
  let warnings = 0;

  for (const skill of skills) {
    const errs = skill.issues.filter((i) => i.level === "error");
    const warns = skill.issues.filter((i) => i.level === "warning");
    errors += errs.length;
    warnings += warns.length;

    if (errs.length === 0 && warns.length === 0) {
      console.log(`  ✓ ${skill.name}`);
      const desc = String(skill.frontmatter.description ?? "").slice(0, 80);
      if (desc) console.log(`      ${desc}${desc.length >= 80 ? "…" : ""}`);
      continue;
    }

    console.log(`  ${errs.length ? "✗" : "!"} ${skill.name}`);
    for (const issue of skill.issues) {
      const mark = issue.level === "error" ? "error" : "warn ";
      console.log(`      [${mark}] ${issue.code}: ${issue.message}`);
    }
  }

  console.log("");
  console.log(`summary: ${skills.length} skills, ${errors} error(s), ${warnings} warning(s)`);

  if (errors > 0 || (opts.strict && warnings > 0)) {
    process.exitCode = 1;
  }
}
