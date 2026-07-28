import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { discoverSkills } from "../src/core/skills.ts";
import { extractReferences } from "../src/core/references.ts";
import { runValidate } from "../src/commands/validate.ts";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-validate-"));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const DESC = "A sufficiently long description of what and when to use it.";

/**
 * Where `runValidate` looks, per the default config. Tests that drive the
 * command must write here; tests that call `discoverSkills` directly pass their
 * own root.
 */
const CORE_SKILLS = "agents/skills";

/** Write a skill directory whose manifest filename is caller-controlled. */
function writeSkill(
  name: string,
  opts: {
    manifest?: string;
    frontmatter?: string;
    body?: string;
    root?: string;
  } = {},
): void {
  const dir = path.join(opts.root ?? tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  const fm = opts.frontmatter ?? "";
  fs.writeFileSync(
    path.join(dir, opts.manifest ?? "SKILL.md"),
    `---\nname: ${name}\ndescription: ${DESC}\n${fm}---\n${opts.body ?? "body"}\n`,
    "utf8",
  );
}

const codesFor = (name: string) =>
  discoverSkills(tmp)
    .find((s) => s.name === name)
    ?.issues.map((i) => i.code);

describe("discoverSkills — manifest casing", () => {
  it("accepts an exact SKILL.md", () => {
    writeSkill("good");
    assert.deepEqual(discoverSkills(tmp).map((s) => s.name), ["good"]);
    assert.deepEqual(codesFor("good"), []);
  });

  it("reports a lowercase skill.md instead of silently skipping it", () => {
    // Platform-independent: only one casing ever exists on disk, so this
    // asserts identically on APFS (where existsSync used to match it) and on
    // Linux (where the directory used to vanish from the inventory).
    writeSkill("wrong-case", { manifest: "skill.md" });
    assert.deepEqual(
      discoverSkills(tmp).map((s) => s.name),
      ["wrong-case"],
      "the directory must appear in the inventory on every filesystem",
    );
    assert.deepEqual(codesFor("wrong-case"), ["manifest-case"]);
  });

  it("reports other case variants too", () => {
    writeSkill("shouty", { manifest: "SKILL.MD" });
    assert.deepEqual(codesFor("shouty"), ["manifest-case"]);
  });

  it("still reports frontmatter issues alongside the casing error", () => {
    writeSkill("both", {
      manifest: "skill.md",
      frontmatter: "stray-field: x\n",
    });
    assert.deepEqual(codesFor("both"), ["manifest-case", "unknown-field"]);
  });

  it("does not treat a directory without any SKILL.md as a skill", () => {
    const dir = path.join(tmp, "not-a-skill");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILLS.md"), "# plural, not a manifest\n");
    fs.writeFileSync(path.join(dir, "README.md"), "# docs\n");
    assert.deepEqual(discoverSkills(tmp), []);
  });

  it("skips dotted directories", () => {
    const dir = path.join(tmp, ".hidden");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: hidden\n---\nx\n`);
    assert.deepEqual(discoverSkills(tmp), []);
  });

  it("returns skills sorted by name", () => {
    writeSkill("zebra");
    writeSkill("alpha");
    assert.deepEqual(discoverSkills(tmp).map((s) => s.name), ["alpha", "zebra"]);
  });
});

describe("discoverSkills — empty and missing roots", () => {
  it("returns [] for a missing root", () => {
    assert.deepEqual(discoverSkills(path.join(tmp, "nope")), []);
  });

  it("returns [] for an empty root", () => {
    assert.deepEqual(discoverSkills(tmp), []);
  });
});

describe("extractReferences", () => {
  it("finds markdown links and bare spec-directory paths", () => {
    const body = [
      "See [the guide](references/REFERENCE.md) for details.",
      "Run the script:",
      "scripts/extract.py",
      "Template at `assets/template.json`.",
    ].join("\n");
    assert.deepEqual(extractReferences(body).sort(), [
      "assets/template.json",
      "references/REFERENCE.md",
      "scripts/extract.py",
    ]);
  });

  it("ignores external and non-file targets", () => {
    const body = [
      "[site](https://example.com/x.md)",
      "[anchor](#section)",
      "[abs](/etc/passwd)",
      "[mail](mailto:a@b.c)",
    ].join("\n");
    assert.deepEqual(extractReferences(body), []);
  });

  it("ignores placeholder templates", () => {
    const body = "[x](scripts/<name>.sh) and [y](references/{topic}.md)";
    assert.deepEqual(extractReferences(body), []);
  });

  it("strips link anchors and deduplicates", () => {
    const body = "[a](references/R.md#one) and [b](references/R.md#two)";
    assert.deepEqual(extractReferences(body), ["references/R.md"]);
  });
});

describe("reference checks", () => {
  it("warns when a referenced file is missing", () => {
    writeSkill("refs", { body: "See [guide](references/REFERENCE.md)." });
    assert.deepEqual(codesFor("refs"), ["reference-missing"]);
  });

  it("is clean when the referenced file exists", () => {
    writeSkill("refs", { body: "See [guide](references/REFERENCE.md)." });
    const refDir = path.join(tmp, "refs", "references");
    fs.mkdirSync(refDir, { recursive: true });
    fs.writeFileSync(path.join(refDir, "REFERENCE.md"), "# ref\n");
    assert.deepEqual(codesFor("refs"), []);
  });

  it("warns when a reference nests more than one level deep", () => {
    writeSkill("deep", { body: "See [x](references/deep/nested/X.md)." });
    const nested = path.join(tmp, "deep", "references", "deep", "nested");
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, "X.md"), "# x\n");
    assert.deepEqual(codesFor("deep"), ["reference-deep"]);
  });

  it("does not warn on external links", () => {
    writeSkill("ext", { body: "See [site](https://example.com/guide.md)." });
    assert.deepEqual(codesFor("ext"), []);
  });

  it("ignores references outside the spec's bundle directories", () => {
    // Illustrative filenames in example tables and cross-skill links are not
    // bundled-resource references; flagging them was 11 of 85 hits on a real
    // 190-skill corpus, all false positives.
    writeSkill("illustrative", {
      body: [
        "| [0001](0001-use-postgresql.md) | Use PostgreSQL | Accepted |",
        "See [other](../other-skill/SKILL.md).",
        "A link looks like [text](file.md).",
      ].join("\n"),
    });
    assert.deepEqual(codesFor("illustrative"), []);
  });
});

describe("validate --json", () => {
  /** These drive runValidate, so fixtures must live where config points. */
  const root = () => path.join(tmp, CORE_SKILLS);
  const write = (
    name: string,
    opts: { frontmatter?: string; body?: string } = {},
  ) => writeSkill(name, { ...opts, root: root() });

  /** Capture stdout while running fn. */
  function capture(fn: () => void): string {
    const chunks: string[] = [];
    const orig = console.log;
    console.log = (...args: unknown[]) => void chunks.push(args.join(" "));
    try {
      fn();
    } finally {
      console.log = orig;
    }
    return chunks.join("\n");
  }

  function run(opts: { strict?: boolean; json?: boolean }): {
    out: string;
    exitCode: number;
  } {
    const before = process.exitCode;
    process.exitCode = 0;
    const out = capture(() => runValidate({ cwd: tmp, ...opts }));
    const exitCode = Number(process.exitCode ?? 0);
    process.exitCode = before;
    return { out, exitCode };
  }

  it("emits a single parseable document on stdout", () => {
    write("good");
    const { out } = run({ json: true });
    const report = JSON.parse(out);
    assert.equal(report.version, 1);
    assert.equal(report.summary.skills, 1);
    assert.equal(report.summary.errors, 0);
    assert.equal(report.skills[0].name, "good");
    assert.equal(report.skills[0].ok, true);
  });

  it("reports issues with level, code, and message", () => {
    write("bad", { frontmatter: `compatibility: ${"x".repeat(600)}\n` });
    const report = JSON.parse(run({ json: true }).out);
    assert.equal(report.summary.errors, 1);
    assert.equal(report.skills[0].ok, false);
    assert.deepEqual(report.skills[0].issues[0].level, "error");
    assert.deepEqual(report.skills[0].issues[0].code, "compatibility-too-long");
  });

  it("produces valid JSON for an empty skills root", () => {
    const report = JSON.parse(run({ json: true }).out);
    assert.equal(report.summary.skills, 0);
    assert.deepEqual(report.skills, []);
  });

  it("matches human mode's exit code in every combination", () => {
    write("clean");
    write("warned", { frontmatter: "stray: x\n" });
    write("failed", { frontmatter: `compatibility: ${"x".repeat(600)}\n` });

    for (const strict of [false, true]) {
      assert.equal(
        run({ json: true, strict }).exitCode,
        run({ json: false, strict }).exitCode,
        `exit codes must agree with strict=${strict}`,
      );
    }
  });

  it("promotes warnings to a failure under --strict, in both modes", () => {
    write("warned", { frontmatter: "stray: x\n" });
    assert.equal(run({ json: false, strict: false }).exitCode, 0);
    assert.equal(run({ json: false, strict: true }).exitCode, 1);
    assert.equal(run({ json: true, strict: true }).exitCode, 1);
  });
});
