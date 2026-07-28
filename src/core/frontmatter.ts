/**
 * Minimal YAML frontmatter parser for SKILL.md (no full YAML dependency for body).
 */

export interface SkillFrontmatter {
  name?: string;
  description?: string;
  license?: string;
  compatibility?: string;
  metadata?: Record<string, string>;
  "allowed-tools"?: string;
  [key: string]: unknown;
}

export interface ParsedSkillMd {
  frontmatter: SkillFrontmatter;
  body: string;
  raw: string;
  /**
   * Raw, pre-unquote scalar text per field — `metadata.<key>` for nested ones.
   *
   * The parser normalizes every scalar to a string, which makes `version: 1.0`
   * indistinguishable from `version: "1.0"` downstream. The spec requires
   * `metadata` to be a string→string map, so validation needs the original text
   * to tell a quoted string from a bare number. Block and quoted-multiline
   * scalars are always strings and are deliberately not recorded here.
   */
  rawScalars: Record<string, string>;
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export function parseSkillMd(raw: string): ParsedSkillMd {
  const match = raw.match(FRONTMATTER_RE);
  if (!match) {
    return { frontmatter: {}, body: raw, raw, rawScalars: {} };
  }
  const yamlBlock = match[1] ?? "";
  const body = match[2] ?? "";
  const rawScalars: Record<string, string> = {};
  return {
    frontmatter: parseSimpleYaml(yamlBlock, rawScalars),
    body,
    raw,
    rawScalars,
  };
}

/** Enough YAML for skill frontmatter; nested maps only one level under metadata. */
function parseSimpleYaml(
  text: string,
  rawScalars: Record<string, string> = {},
): SkillFrontmatter {
  const result: SkillFrontmatter = {};
  const lines = text.split(/\r?\n/);
  let i = 0;
  let currentKey: string | null = null;
  let inMetadata = false;
  const metadata: Record<string, string> = {};

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trimEnd();

    if (!trimmed || trimmed.startsWith("#")) {
      i++;
      continue;
    }

    // Nested under metadata:
    if (inMetadata) {
      const nested = line.match(/^ {2}([A-Za-z0-9_-]+):\s*(.*)$/);
      if (nested) {
        metadata[nested[1]!] = unquote(nested[2] ?? "");
        rawScalars[`metadata.${nested[1]!}`] = nested[2] ?? "";
        i++;
        continue;
      }
      if (!line.startsWith(" ") && !line.startsWith("\t")) {
        inMetadata = false;
        result.metadata = metadata;
        // fall through to parse this line as top-level
      } else {
        i++;
        continue;
      }
    }

    // Multiline folded/literal description
    const keyMatch = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!keyMatch) {
      i++;
      continue;
    }

    const key = keyMatch[1]!;
    let value = keyMatch[2] ?? "";

    if (key === "metadata" && (value === "" || value === "{}")) {
      inMetadata = true;
      currentKey = key;
      i++;
      continue;
    }

    if (value === ">" || value === "|" || value === ">-" || value === "|-") {
      const parts: string[] = [];
      i++;
      while (i < lines.length) {
        const next = lines[i] ?? "";
        if (next.match(/^[A-Za-z0-9_-]+:/) && !next.startsWith(" ")) break;
        if (next.trim() === "" && parts.length > 0) {
          // blank line inside block
          parts.push("");
          i++;
          continue;
        }
        if (!next.startsWith(" ") && !next.startsWith("\t") && next.trim() !== "") break;
        parts.push(next.replace(/^ {2}/, "").trimEnd());
        i++;
      }
      value = parts.join(value.startsWith("|") ? "\n" : " ").trim();
      result[key] = unquote(value);
      continue;
    }

    // Quoted multiline starting with "
    if (value.startsWith('"') && !value.endsWith('"') && value !== '"') {
      let acc = value.slice(1);
      i++;
      while (i < lines.length) {
        const next = lines[i] ?? "";
        if (next.includes('"')) {
          acc += " " + next.replace(/"\s*$/, "").trim();
          break;
        }
        acc += " " + next.trim();
        i++;
      }
      result[key] = acc.replace(/\\n/g, "\n");
      i++;
      continue;
    }

    result[key] = unquote(value);
    rawScalars[key] = value;
    currentKey = key;
    i++;
  }

  if (inMetadata && Object.keys(metadata).length > 0) {
    result.metadata = metadata;
  }

  void currentKey;
  return result;
}

function unquote(v: string): string {
  const s = v.trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

export interface SkillValidationIssue {
  level: "error" | "warning";
  code: string;
  message: string;
}

export interface SkillValidationContext {
  /** Parent directory name — `name` must match it. */
  dirName: string;
  /** Body line count. The spec's bar is lines, not bytes. */
  bodyLines: number;
  /** Pre-unquote scalar text from `parseSkillMd`, for type checks. */
  rawScalars?: Record<string, string>;
}

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The complete set of fields agentskills.io defines. Anything else belongs
 * under `metadata`, which the spec reserves for client-specific extensions.
 */
export const SPEC_FIELDS = [
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
] as const;

/** Spec bar: "Keep your main SKILL.md under 500 lines." */
const MAX_BODY_LINES = 500;
const MAX_COMPATIBILITY = 500;

/**
 * Unquoted YAML scalars that resolve to a non-string type under the 1.2 core
 * schema. Used to catch `version: 1.0` where the spec requires a string.
 */
const NON_STRING_SCALAR_RE =
  /^(null|Null|NULL|~|true|True|TRUE|false|False|FALSE|[-+]?\d+|[-+]?\d*\.\d+([eE][-+]?\d+)?|[-+]?\.(inf|Inf|INF)|\.(nan|NaN|NAN)|0x[0-9a-fA-F]+|0o[0-7]+)$/;

function isQuoted(s: string): boolean {
  return (
    s.length >= 2 &&
    ((s.startsWith('"') && s.endsWith('"')) ||
      (s.startsWith("'") && s.endsWith("'")))
  );
}

/**
 * True when raw YAML scalar text would parse as something other than a string.
 * Empty is treated as a string — `compatibility-empty` covers that case with a
 * better message.
 */
export function rawScalarIsNonString(raw: string | undefined): boolean {
  if (raw === undefined) return false;
  const s = raw.trim();
  if (s === "" || isQuoted(s)) return false;
  return NON_STRING_SCALAR_RE.test(s);
}

export function validateSkillFrontmatter(
  frontmatter: SkillFrontmatter,
  opts: SkillValidationContext,
): SkillValidationIssue[] {
  const issues: SkillValidationIssue[] = [];
  const { dirName, bodyLines } = opts;
  const rawScalars = opts.rawScalars ?? {};

  if (!frontmatter.name || String(frontmatter.name).trim() === "") {
    issues.push({
      level: "error",
      code: "missing-name",
      message: "frontmatter.name is required",
    });
  } else {
    const name = String(frontmatter.name);
    if (name.length > 64) {
      issues.push({
        level: "error",
        code: "name-too-long",
        message: `name must be ≤64 chars (got ${name.length})`,
      });
    }
    if (!NAME_RE.test(name)) {
      issues.push({
        level: "error",
        code: "name-invalid",
        message:
          "name must be lowercase alphanumeric with single hyphens (no leading/trailing/consecutive hyphens)",
      });
    }
    if (name !== dirName) {
      issues.push({
        level: "error",
        code: "name-mismatch",
        message: `name "${name}" must match parent directory "${dirName}"`,
      });
    }
  }

  if (!frontmatter.description || String(frontmatter.description).trim() === "") {
    issues.push({
      level: "error",
      code: "missing-description",
      message: "frontmatter.description is required",
    });
  } else {
    const desc = String(frontmatter.description);
    if (desc.length > 1024) {
      issues.push({
        level: "error",
        code: "description-too-long",
        message: `description must be ≤1024 chars (got ${desc.length})`,
      });
    }
    if (desc.length < 20) {
      issues.push({
        level: "warning",
        code: "description-short",
        message:
          "description is very short — include what it does AND when to use it (helps discovery)",
      });
    }
  }

  // Optional fields. Absent is always fine; present must satisfy the spec.

  if (frontmatter.compatibility !== undefined) {
    const compat = String(frontmatter.compatibility);
    if (compat.trim() === "") {
      issues.push({
        level: "error",
        code: "compatibility-empty",
        message:
          "compatibility must be 1-500 chars if provided — omit the field instead of leaving it empty",
      });
    } else if (compat.length > MAX_COMPATIBILITY) {
      issues.push({
        level: "error",
        code: "compatibility-too-long",
        message: `compatibility must be ≤${MAX_COMPATIBILITY} chars (got ${compat.length})`,
      });
    }
  }

  for (const field of ["license", "compatibility", "allowed-tools"] as const) {
    if (frontmatter[field] === undefined) continue;
    if (
      typeof frontmatter[field] !== "string" ||
      rawScalarIsNonString(rawScalars[field])
    ) {
      issues.push({
        level: "error",
        code: `${field === "allowed-tools" ? "allowed-tools" : field}-type`,
        message: `${field} must be a string — quote the value if it looks like a number or boolean`,
      });
    }
  }

  if (frontmatter.metadata !== undefined) {
    const meta = frontmatter.metadata;
    if (typeof meta !== "object" || meta === null || Array.isArray(meta)) {
      issues.push({
        level: "error",
        code: "metadata-type",
        message: "metadata must be a map from string keys to string values",
      });
    } else {
      for (const [key, value] of Object.entries(meta)) {
        if (
          typeof value !== "string" ||
          rawScalarIsNonString(rawScalars[`metadata.${key}`])
        ) {
          issues.push({
            level: "error",
            code: "metadata-type",
            message: `metadata.${key} must be a string — quote it (e.g. version: "1.0")`,
          });
        }
      }
    }
  }

  for (const key of Object.keys(frontmatter)) {
    if (!(SPEC_FIELDS as readonly string[]).includes(key)) {
      issues.push({
        level: "warning",
        code: "unknown-field",
        message: `"${key}" is not an Agent Skills field — move it under metadata: to avoid being ignored`,
      });
    }
  }

  if (bodyLines > MAX_BODY_LINES) {
    issues.push({
      level: "warning",
      code: "body-long",
      message: `SKILL.md body is ${bodyLines} lines — keep it under ${MAX_BODY_LINES} and split detail into references/ (progressive disclosure)`,
    });
  }

  return issues;
}
