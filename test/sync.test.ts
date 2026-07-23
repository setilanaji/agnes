import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runInit } from "../src/commands/init.ts";
import { runValidate } from "../src/commands/validate.ts";
import { discoverSkills } from "../src/core/skills.ts";

describe("agnes init + layout", () => {
  let tmp: string;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-test-"));
  });

  after(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("scaffolds core and links adapters", () => {
    runInit({
      cwd: tmp,
      exampleSkill: true,
      method: "symlink",
      adapters: ["universal", "claude-code", "cursor"],
    });

    assert.ok(fs.existsSync(path.join(tmp, "agnes.yaml")));
    assert.ok(fs.existsSync(path.join(tmp, "AGENTS.md")));
    assert.ok(fs.existsSync(path.join(tmp, "agents/skills/hello-agnes/SKILL.md")));
    assert.ok(fs.existsSync(path.join(tmp, "CLAUDE.md")));

    const agentsSkills = path.join(tmp, ".agents/skills");
    const claudeSkills = path.join(tmp, ".claude/skills");
    assert.ok(fs.existsSync(agentsSkills) || fs.lstatSync(agentsSkills).isSymbolicLink());
    assert.ok(fs.lstatSync(claudeSkills).isSymbolicLink() || fs.existsSync(claudeSkills));

    const skills = discoverSkills(path.join(tmp, "agents/skills"));
    assert.equal(skills.length, 1);
    assert.equal(skills[0]!.name, "hello-agnes");

    process.exitCode = 0;
    runValidate({ cwd: tmp });
    assert.equal(process.exitCode ?? 0, 0);
  });
});
