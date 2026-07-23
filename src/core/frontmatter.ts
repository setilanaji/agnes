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
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export function parseSkillMd(raw: string): ParsedSkillMd {
  const match = raw.match(FRONTMATTER_RE);
  if (!match) {
    return { frontmatter: {}, body: raw, raw };
  }
  const yamlBlock = match[1] ?? "";
  const body = match[2] ?? "";
  return {
    frontmatter: parseSimpleYaml(yamlBlock),
    body,
    raw,
  };
}

/** Enough YAML for skill frontmatter; nested maps only one level under metadata. */
function parseSimpleYaml(text: string): SkillFrontmatter {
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

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateSkillFrontmatter(
  frontmatter: SkillFrontmatter,
  opts: { dirName: string; bodyLength: number },
): SkillValidationIssue[] {
  const issues: SkillValidationIssue[] = [];
  const { dirName, bodyLength } = opts;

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

  if (bodyLength > 500 * 80) {
    issues.push({
      level: "warning",
      code: "body-long",
      message:
        "SKILL.md body is large — prefer splitting detail into references/ (progressive disclosure)",
    });
  }

  return issues;
}
