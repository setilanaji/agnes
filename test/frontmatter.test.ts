import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseSkillMd,
  validateSkillFrontmatter,
} from "../src/core/frontmatter.ts";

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
      { dirName: "code-review", bodyLength: 100 },
    );
    assert.equal(issues.filter((i) => i.level === "error").length, 0);
  });

  it("flags name mismatch", () => {
    const issues = validateSkillFrontmatter(
      {
        name: "other",
        description: "A sufficiently long description for the skill here.",
      },
      { dirName: "code-review", bodyLength: 10 },
    );
    assert.ok(issues.some((i) => i.code === "name-mismatch"));
  });
});
