import path from "node:path";
import { loadConfig, coreSkillsDir } from "../core/config.js";
import { discoverSkills, type SkillPackage } from "../core/skills.js";
import { relDisplay } from "../core/link.js";

export interface ValidateOptions {
  cwd?: string;
  strict?: boolean;
  json?: boolean;
}

/** Stable shape consumed by CI. Additive changes only once published. */
export interface ValidateReport {
  version: 1;
  skillsRoot: string;
  summary: { skills: number; errors: number; warnings: number };
  skills: Array<{
    name: string;
    path: string;
    ok: boolean;
    issues: Array<{ level: "error" | "warning"; code: string; message: string }>;
  }>;
}

function countIssues(skills: SkillPackage[]): {
  errors: number;
  warnings: number;
} {
  let errors = 0;
  let warnings = 0;
  for (const skill of skills) {
    for (const issue of skill.issues) {
      if (issue.level === "error") errors++;
      else warnings++;
    }
  }
  return { errors, warnings };
}

export function buildReport(
  cwd: string,
  skillsRoot: string,
  skills: SkillPackage[],
): ValidateReport {
  const { errors, warnings } = countIssues(skills);
  return {
    version: 1,
    skillsRoot: relDisplay(cwd, skillsRoot),
    summary: { skills: skills.length, errors, warnings },
    skills: skills.map((skill) => ({
      name: skill.name,
      path: relDisplay(cwd, skill.dir),
      ok: skill.issues.every((i) => i.level !== "error"),
      issues: skill.issues,
    })),
  };
}

export function runValidate(opts: ValidateOptions = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config } = loadConfig(cwd);
  const skillsRoot = coreSkillsDir(cwd, config);
  const skills = discoverSkills(skillsRoot);
  const { errors, warnings } = countIssues(skills);

  if (opts.json) {
    // stdout must be exactly one parseable document — CI pipes this to jq.
    console.log(JSON.stringify(buildReport(cwd, skillsRoot, skills), null, 2));
  } else {
    renderHuman(cwd, skillsRoot, skills, errors, warnings);
  }

  // An empty skills root is a --strict failure. Preserved verbatim from the
  // pre-refactor implementation so --json cannot change exit semantics.
  if (skills.length === 0) {
    process.exitCode = opts.strict ? 1 : 0;
    return;
  }

  if (errors > 0 || (opts.strict && warnings > 0)) {
    process.exitCode = 1;
  }
}

function renderHuman(
  cwd: string,
  skillsRoot: string,
  skills: SkillPackage[],
  errors: number,
  warnings: number,
): void {
  console.log(
    `agnes validate  ${relDisplay(cwd, skillsRoot)}  (${skills.length} skill(s))`,
  );
  console.log(
    "  rules: agentskills.io (name, description, dir match, field types + limits, body size, references)\n",
  );

  if (skills.length === 0) {
    console.warn("No skills found.");
    return;
  }

  for (const skill of skills) {
    const errs = skill.issues.filter((i) => i.level === "error");
    const warns = skill.issues.filter((i) => i.level === "warning");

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
  console.log(
    `summary: ${skills.length} skills, ${errors} error(s), ${warnings} warning(s)`,
  );
}
