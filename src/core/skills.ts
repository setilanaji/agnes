import fs from "node:fs";
import path from "node:path";
import {
  parseSkillMd,
  validateSkillFrontmatter,
  type SkillValidationIssue,
} from "./frontmatter.js";

export interface SkillPackage {
  name: string;
  dir: string;
  skillMdPath: string;
  frontmatter: ReturnType<typeof parseSkillMd>["frontmatter"];
  issues: SkillValidationIssue[];
}

export function discoverSkills(skillsRoot: string): SkillPackage[] {
  if (!fs.existsSync(skillsRoot)) return [];

  const entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
  const skills: SkillPackage[] = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    if (ent.name.startsWith(".")) continue;

    const dir = path.join(skillsRoot, ent.name);
    const skillMdPath = path.join(dir, "SKILL.md");
    if (!fs.existsSync(skillMdPath)) continue;

    const raw = fs.readFileSync(skillMdPath, "utf8");
    const parsed = parseSkillMd(raw);
    const issues = validateSkillFrontmatter(parsed.frontmatter, {
      dirName: ent.name,
      bodyLength: parsed.body.length,
    });

    skills.push({
      name: ent.name,
      dir,
      skillMdPath,
      frontmatter: parsed.frontmatter,
      issues,
    });
  }

  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

export function skillTemplate(name: string, description: string): string {
  return `---
name: ${name}
description: >-
  ${description}
---

# ${titleCase(name)}

## When to use

Describe the situations that should activate this skill.

## Steps

1. Clarify the goal and constraints.
2. Follow the procedure below.
3. Verify the result before finishing.

## Procedure

<!-- Portable instructions: prefer shell scripts under scripts/ and MCP tools over harness-specific APIs. -->

1. ...
2. ...

## Verification

- [ ] Outcome matches the request
- [ ] No secrets committed
`;
}

function titleCase(slug: string): string {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function createSkillDir(
  skillsRoot: string,
  name: string,
  description: string,
  opts?: { withScripts?: boolean; withReferences?: boolean },
): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
    throw new Error(
      `Invalid skill name "${name}". Use lowercase letters, digits, and single hyphens.`,
    );
  }

  const dir = path.join(skillsRoot, name);
  if (fs.existsSync(dir)) {
    throw new Error(`Skill already exists: ${dir}`);
  }

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), skillTemplate(name, description), "utf8");

  if (opts?.withScripts) {
    fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "scripts", ".gitkeep"),
      "",
      "utf8",
    );
  }
  if (opts?.withReferences) {
    fs.mkdirSync(path.join(dir, "references"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "references", "REFERENCE.md"),
      `# ${name} reference\n\nLong-form material loaded on demand.\n`,
      "utf8",
    );
  }

  return dir;
}
