import fs from "node:fs";
import path from "node:path";
import type { SkillValidationIssue } from "./frontmatter.js";

/**
 * Structural checks on the file references inside a SKILL.md body.
 *
 * The spec asks for relative paths from the skill root, kept one level deep:
 * "Keep file references one level deep from `SKILL.md`. Avoid deeply nested
 * reference chains." Both rules are advisory, so both report as warnings.
 */

/** Markdown inline links: [text](target). */
const MD_LINK_RE = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/**
 * Bare mentions of the spec's three optional directories, e.g. the
 * `scripts/extract.py` line in the specification's own example.
 */
const BARE_PATH_RE = /(?:^|[\s`(])((?:scripts|references|assets)\/[\w.\-/]+)/g;

/** Anything that is not a relative path inside the skill directory. */
function isExternal(target: string): boolean {
  return (
    target === "" ||
    target.startsWith("#") ||
    target.startsWith("/") ||
    target.startsWith("mailto:") ||
    /^[a-z][a-z0-9+.-]*:/i.test(target)
  );
}

/**
 * Placeholder-looking references — `scripts/<name>.sh`, `references/{topic}.md`.
 * Template syntax is not a real path and must not produce a missing-file
 * warning.
 */
function isPlaceholder(target: string): boolean {
  return /[<>{}*?]/.test(target);
}

/** Relative file references mentioned in a SKILL.md body, deduplicated. */
export function extractReferences(body: string): string[] {
  const found = new Set<string>();

  for (const m of body.matchAll(MD_LINK_RE)) {
    const target = (m[1] ?? "").split("#")[0] ?? "";
    if (!isExternal(target) && !isPlaceholder(target)) found.add(target);
  }
  for (const m of body.matchAll(BARE_PATH_RE)) {
    const target = (m[1] ?? "").replace(/[.,;:]+$/, "");
    if (!isExternal(target) && !isPlaceholder(target)) found.add(target);
  }

  return [...found];
}

/** Directory levels below the skill root. `references/X.md` is 1. */
function depthOf(target: string): number {
  return target.split("/").filter((s) => s !== "" && s !== ".").length - 1;
}

/** The spec's three optional bundle directories. */
const BUNDLE_DIRS = /^(scripts|references|assets)\//;

/**
 * Only references into the spec's bundle directories are checked.
 *
 * Measured against 190 real skills: of 85 raw `reference-missing` hits, 74
 * pointed into `scripts/`, `references/`, or `assets/` and were genuine
 * unbundled resources. The other 11 were noise of a kind no existence check
 * should flag — illustrative filenames inside example tables
 * (`[0001](0001-use-postgresql.md)` in a doc about ADR indexes), cross-skill
 * `../other-skill/SKILL.md` links, and generic placeholders like `file.md` in
 * documentation *about* markdown. Restricting to bundle directories keeps the
 * signal and drops that whole class.
 */
function isBundleReference(target: string): boolean {
  return BUNDLE_DIRS.test(target);
}

export function validateReferences(
  dir: string,
  body: string,
): SkillValidationIssue[] {
  const issues: SkillValidationIssue[] = [];

  for (const ref of extractReferences(body).filter(isBundleReference)) {
    if (depthOf(ref) > 1) {
      issues.push({
        level: "warning",
        code: "reference-deep",
        message: `"${ref}" is more than one level deep — keep references one level from SKILL.md`,
      });
    }
    if (!fs.existsSync(path.resolve(dir, ref))) {
      issues.push({
        level: "warning",
        code: "reference-missing",
        message: `"${ref}" is referenced but does not exist in the skill directory`,
      });
    }
  }

  return issues;
}
