import fs from "node:fs";
import path from "node:path";
import {
  parseSkillMd,
  validateSkillFrontmatter,
  type SkillValidationIssue,
} from "./frontmatter.js";
import { validateReferences } from "./references.js";

export interface SkillPackage {
  name: string;
  dir: string;
  skillMdPath: string;
  frontmatter: ReturnType<typeof parseSkillMd>["frontmatter"];
  issues: SkillValidationIssue[];
}

const MANIFEST = "SKILL.md";

/**
 * Locate a skill's manifest by exact name.
 *
 * `fs.existsSync(dir + "/SKILL.md")` is case-insensitive on APFS and NTFS, so a
 * directory holding `skill.md` looks valid on macOS and does not exist at all on
 * Linux — the skill validates clean on one machine and is invisible on the
 * other, while its files ship to every vendor tree either way. Matching the
 * directory entry exactly makes the result identical on both, and a
 * case-variant is reported rather than silently skipped.
 *
 * A directory with no case-variant of `SKILL.md` is simply not a skill, and is
 * skipped as before.
 */
function findManifest(dir: string): { name: string; exact: boolean } | null {
  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return null;
  }
  if (entries.includes(MANIFEST)) return { name: MANIFEST, exact: true };
  const variant = entries.find(
    (n) => n.toLowerCase() === MANIFEST.toLowerCase(),
  );
  return variant ? { name: variant, exact: false } : null;
}

export function discoverSkills(skillsRoot: string): SkillPackage[] {
  if (!fs.existsSync(skillsRoot)) return [];

  const entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
  const skills: SkillPackage[] = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    if (ent.name.startsWith(".")) continue;

    const dir = path.join(skillsRoot, ent.name);
    const manifest = findManifest(dir);
    if (!manifest) continue;

    const skillMdPath = path.join(dir, manifest.name);
    const raw = fs.readFileSync(skillMdPath, "utf8");
    const parsed = parseSkillMd(raw);
    const issues = validateSkillFrontmatter(parsed.frontmatter, {
      dirName: ent.name,
      bodyLines: countLines(parsed.body),
      rawScalars: parsed.rawScalars,
    });

    if (!manifest.exact) {
      issues.unshift({
        level: "error",
        code: "manifest-case",
        message: `manifest is "${manifest.name}" — the spec requires exactly "${MANIFEST}"; this skill is invisible to agents on case-sensitive filesystems`,
      });
    }

    issues.push(...validateReferences(dir, parsed.body));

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

/**
 * Body line count for the spec's "under 500 lines" bar.
 *
 * A trailing newline terminates the last line rather than starting a new one,
 * so "a\n" is one line. Without this, every file ending in a newline — which is
 * most of them — would count one line too many and trip the bar early.
 */
export function countLines(body: string): number {
  const normalized = body.endsWith("\n") ? body.slice(0, -1) : body;
  if (normalized === "") return 0;
  return normalized.split(/\r?\n/).length;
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
