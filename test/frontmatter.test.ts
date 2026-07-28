import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseSkillMd,
  validateSkillFrontmatter,
  rawScalarIsNonString,
  type SkillValidationIssue,
} from "../src/core/frontmatter.ts";
import { countLines } from "../src/core/skills.ts";

/** Parse a whole SKILL.md and validate it the way discoverSkills does. */
function check(raw: string, dirName = "t"): SkillValidationIssue[] {
  const parsed = parseSkillMd(raw);
  return validateSkillFrontmatter(parsed.frontmatter, {
    dirName,
    bodyLines: countLines(parsed.body),
    rawScalars: parsed.rawScalars,
  });
}

const codes = (issues: SkillValidationIssue[]) => issues.map((i) => i.code);
const DESC = "A sufficiently long description of what and when to use it.";

/** Build a SKILL.md from frontmatter lines plus an optional body. */
function skill(frontmatter: string, body = "body"): string {
  return `---\nname: t\ndescription: ${DESC}\n${frontmatter}---\n${body}\n`;
}

describe("parseSkillMd", () => {
  it("parses name and description", () => {
    const raw = `---
name: code-review
description: Review PRs for quality and security.
---

# Body
`;
    const parsed = parseSkillMd(raw);
    assert.equal(parsed.frontmatter.name, "code-review");
    assert.equal(
      parsed.frontmatter.description,
      "Review PRs for quality and security.",
    );
    assert.match(parsed.body, /# Body/);
  });

  it("parses folded description", () => {
    const raw = `---
name: hello
description: >-
  Line one.
  Line two.
---

x
`;
    const parsed = parseSkillMd(raw);
    assert.equal(parsed.frontmatter.name, "hello");
    assert.match(String(parsed.frontmatter.description), /Line one/);
  });
});

describe("validateSkillFrontmatter", () => {
  it("accepts valid skill", () => {
    const issues = validateSkillFrontmatter(
      {
        name: "code-review",
        description:
          "Review pull requests for quality, security, and style. Use when reviewing PRs.",
      },
      { dirName: "code-review", bodyLines: 10 },
    );
    assert.equal(issues.filter((i) => i.level === "error").length, 0);
  });

  it("flags name mismatch", () => {
    const issues = validateSkillFrontmatter(
      {
        name: "other",
        description: "A sufficiently long description for the skill here.",
      },
      { dirName: "code-review", bodyLines: 1 },
    );
    assert.ok(issues.some((i) => i.code === "name-mismatch"));
  });

  it("accepts a minimal spec-conformant skill", () => {
    assert.deepEqual(codes(check(skill(""))), []);
  });
});

describe("compatibility (spec: 1-500 chars if provided)", () => {
  it("errors over 500 chars", () => {
    const issues = check(skill(`compatibility: ${"x".repeat(600)}\n`));
    assert.deepEqual(codes(issues), ["compatibility-too-long"]);
    assert.equal(issues[0]!.level, "error");
  });

  it("accepts exactly 500 chars", () => {
    assert.deepEqual(codes(check(skill(`compatibility: ${"x".repeat(500)}\n`))), []);
  });

  it("errors when present but empty", () => {
    assert.deepEqual(codes(check(skill("compatibility:\n"))), ["compatibility-empty"]);
  });

  it("accepts absent", () => {
    assert.deepEqual(codes(check(skill(""))), []);
  });
});

describe("field typing (spec: string→string)", () => {
  it("errors on an unquoted numeric metadata value", () => {
    const issues = check(skill("metadata:\n  version: 1.0\n"));
    assert.deepEqual(codes(issues), ["metadata-type"]);
    assert.match(issues[0]!.message, /metadata\.version/);
  });

  it("accepts a quoted metadata value", () => {
    assert.deepEqual(codes(check(skill('metadata:\n  version: "1.0"\n'))), []);
  });

  it("accepts string metadata values", () => {
    assert.deepEqual(codes(check(skill("metadata:\n  author: example-org\n"))), []);
  });

  it("errors on a boolean license", () => {
    assert.deepEqual(codes(check(skill("license: true\n"))), ["license-type"]);
  });

  it("accepts the spec's license example", () => {
    const raw = skill("license: Proprietary. LICENSE.txt has complete terms\n");
    assert.deepEqual(codes(check(raw)), []);
  });

  it("accepts the spec's allowed-tools example", () => {
    const raw = skill("allowed-tools: Bash(git:*) Bash(jq:*) Read\n");
    assert.deepEqual(codes(check(raw)), []);
  });
});

describe("unknown fields", () => {
  it("warns on a field outside the spec's six", () => {
    const issues = check(skill("totally-made-up-field: yes\n"));
    assert.deepEqual(codes(issues), ["unknown-field"]);
    assert.equal(issues[0]!.level, "warning");
  });

  it("warns on a misspelled spec field", () => {
    assert.deepEqual(codes(check(skill("licence: MIT\n"))), ["unknown-field"]);
  });

  it("does not warn on any of the six spec fields", () => {
    const raw = skill(
      'license: MIT\ncompatibility: Requires git\nallowed-tools: Read\nmetadata:\n  author: x\n',
    );
    assert.deepEqual(codes(check(raw)), []);
  });
});

describe("body length (spec: under 500 lines)", () => {
  const body = (n: number) => Array.from({ length: n }, (_, i) => `line ${i}`).join("\n");

  it("warns over 500 lines", () => {
    const issues = check(skill("", body(600)));
    assert.deepEqual(codes(issues), ["body-long"]);
    assert.equal(issues[0]!.level, "warning");
  });

  it("accepts 500 lines", () => {
    assert.deepEqual(codes(check(skill("", body(500)))), []);
  });

  it("counts a trailing newline as terminating the last line", () => {
    assert.equal(countLines(""), 0);
    assert.equal(countLines("\n"), 0);
    assert.equal(countLines("a"), 1);
    assert.equal(countLines("a\n"), 1);
    assert.equal(countLines("a\nb"), 2);
    assert.equal(countLines("a\nb\n"), 2);
    assert.equal(countLines("a\r\nb\r\n"), 2);
  });

  it("does not warn on a long-lined body under 500 lines", () => {
    // The old rule fired at 500*80 chars regardless of line count.
    const wide = Array.from({ length: 100 }, () => "x".repeat(500)).join("\n");
    assert.ok(wide.length > 40_000);
    assert.deepEqual(codes(check(skill("", wide))), []);
  });
});

describe("rawScalarIsNonString", () => {
  it("classifies unquoted non-string scalars", () => {
    for (const s of ["1.0", "42", "true", "FALSE", "null", "~", "0x1f", ".inf"]) {
      assert.equal(rawScalarIsNonString(s), true, `${s} should be non-string`);
    }
  });

  it("classifies strings", () => {
    for (const s of ['"1.0"', "'42'", "example-org", "1.0.0", "MIT", "", "Bash(git:*)"]) {
      assert.equal(rawScalarIsNonString(s), false, `${s} should be a string`);
    }
  });

  it("treats a missing raw value as a string", () => {
    assert.equal(rawScalarIsNonString(undefined), false);
  });
});
