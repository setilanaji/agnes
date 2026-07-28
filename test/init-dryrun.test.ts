import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runInit, defaultMethod, gitignoreNeedsHint } from "../src/commands/init.ts";
import { runSync } from "../src/commands/sync.ts";

/** Swallow command output so test reporting stays readable. */
function quiet<T>(fn: () => T): T {
  const log = console.log;
  const warn = console.warn;
  console.log = () => {};
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.log = log;
    console.warn = warn;
  }
}

describe("agnes init --dry-run", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-dry-"));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("writes nothing at all", () => {
    quiet(() =>
      runInit({
        cwd: tmp,
        dryRun: true,
        method: "symlink",
        adapters: ["universal", "claude-code", "cursor"],
      }),
    );

    assert.deepEqual(fs.readdirSync(tmp), [], "dry run must leave the directory empty");
  });

  it("does not touch files that already exist", () => {
    const agentsMd = path.join(tmp, "AGENTS.md");
    fs.writeFileSync(agentsMd, "# hand written\n", "utf8");
    fs.writeFileSync(path.join(tmp, ".gitignore"), "node_modules/\n", "utf8");

    quiet(() => runInit({ cwd: tmp, dryRun: true, method: "symlink" }));

    assert.equal(fs.readFileSync(agentsMd, "utf8"), "# hand written\n");
    assert.equal(fs.readFileSync(path.join(tmp, ".gitignore"), "utf8"), "node_modules/\n");
    assert.ok(!fs.existsSync(path.join(tmp, "agnes.yaml")));
  });

  it("a real init after a dry run produces the same result as init alone", () => {
    quiet(() => runInit({ cwd: tmp, dryRun: true, method: "symlink" }));
    quiet(() => runInit({ cwd: tmp, method: "symlink" }));

    assert.ok(fs.existsSync(path.join(tmp, "agnes.yaml")));
    assert.ok(fs.existsSync(path.join(tmp, "AGENTS.md")));
    assert.ok(fs.existsSync(path.join(tmp, "agents/skills/hello-agnes/SKILL.md")));
  });
});

describe("agnes sync --dry-run", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-dry-sync-"));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("does not create AGENTS.md", () => {
    // init without sync, then remove AGENTS.md so sync would want to recreate it.
    quiet(() => runInit({ cwd: tmp, method: "symlink", skipSync: true }));
    fs.rmSync(path.join(tmp, "AGENTS.md"));

    quiet(() => runSync({ cwd: tmp, dryRun: true }));

    assert.ok(
      !fs.existsSync(path.join(tmp, "AGENTS.md")),
      "sync --dry-run must not write AGENTS.md",
    );
  });
});

describe("platform link method", () => {
  it("defaults to copy on Windows and symlink elsewhere", () => {
    assert.equal(defaultMethod("win32"), "copy");
    assert.equal(defaultMethod("darwin"), "symlink");
    assert.equal(defaultMethod("linux"), "symlink");
  });
});

describe("gitignore hint", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-gi-"));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("separates the appended block with exactly one blank line", () => {
    fs.writeFileSync(path.join(tmp, ".gitignore"), "node_modules/\ndist/\n", "utf8");

    quiet(() => runInit({ cwd: tmp, method: "symlink", skipSync: true }));

    const gi = fs.readFileSync(path.join(tmp, ".gitignore"), "utf8");
    assert.ok(!/\n{3,}/.test(gi), `expected no run of blank lines, got:\n${gi}`);
    assert.match(gi, /dist\/\n\n# agnes/);
  });

  it("is idempotent", () => {
    quiet(() => runInit({ cwd: tmp, method: "symlink", skipSync: true }));
    const once = fs.readFileSync(path.join(tmp, ".gitignore"), "utf8");

    assert.equal(gitignoreNeedsHint(tmp), false);
    quiet(() => runInit({ cwd: tmp, method: "symlink", skipSync: true, force: true }));

    assert.equal(fs.readFileSync(path.join(tmp, ".gitignore"), "utf8"), once);
  });
});
