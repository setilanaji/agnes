/**
 * Adapter conformance — freezes projected paths and file shapes so a
 * registry/MCP change fails CI before it ships (roadmap Phase 3).
 *
 * These tests encode agnes's *contract*, not live vendor docs. When a vendor
 * actually moves, update the contract table and the registry together.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AGENTS,
  DEFAULT_ADAPTERS,
  listAgents,
  resolveAgent,
  type AgentAdapter,
} from "../src/core/agents.ts";
import {
  DEFAULT_CONFIG,
  writeConfig,
  type AgnesConfig,
} from "../src/core/config.ts";
import {
  DEFAULT_MCP_TARGETS,
  defaultMcpCatalogSource,
  resolveMcpTargets,
  syncMcp,
  type McpTargetId,
} from "../src/core/mcp.ts";
import { runSync } from "../src/commands/sync.ts";

/** Frozen skill-adapter contract. Must match `AGENTS` field-for-field. */
const SKILL_ADAPTER_CONTRACT: ReadonlyArray<{
  id: string;
  projectSkills: string;
  globalSkills: string | null;
  shellFile?: string;
  readsAgentsMd: boolean;
}> = [
  {
    id: "amp",
    projectSkills: ".agents/skills",
    globalSkills: ".config/agents/skills",
    readsAgentsMd: true,
  },
  {
    id: "claude-code",
    projectSkills: ".claude/skills",
    globalSkills: ".claude/skills",
    shellFile: "CLAUDE.md",
    readsAgentsMd: false,
  },
  {
    id: "codex",
    projectSkills: ".agents/skills",
    globalSkills: ".codex/skills",
    readsAgentsMd: true,
  },
  {
    id: "continue",
    projectSkills: ".continue/skills",
    globalSkills: ".continue/skills",
    readsAgentsMd: true,
  },
  {
    id: "cursor",
    projectSkills: ".cursor/skills",
    globalSkills: ".cursor/skills",
    readsAgentsMd: true,
  },
  {
    id: "gemini-cli",
    projectSkills: ".agents/skills",
    globalSkills: ".gemini/skills",
    shellFile: "GEMINI.md",
    readsAgentsMd: true,
  },
  {
    id: "github-copilot",
    projectSkills: ".agents/skills",
    globalSkills: ".copilot/skills",
    readsAgentsMd: true,
  },
  {
    id: "goose",
    projectSkills: ".goose/skills",
    globalSkills: ".config/goose/skills",
    readsAgentsMd: true,
  },
  {
    id: "grok",
    projectSkills: ".grok/skills",
    globalSkills: ".grok/skills",
    readsAgentsMd: true,
  },
  {
    id: "opencode",
    projectSkills: ".agents/skills",
    globalSkills: ".config/opencode/skills",
    readsAgentsMd: true,
  },
  {
    id: "roo",
    projectSkills: ".roo/skills",
    globalSkills: ".roo/skills",
    readsAgentsMd: true,
  },
  {
    id: "universal",
    projectSkills: ".agents/skills",
    globalSkills: ".agents/skills",
    readsAgentsMd: true,
  },
  {
    id: "windsurf",
    projectSkills: ".windsurf/skills",
    globalSkills: ".codeium/windsurf/skills",
    readsAgentsMd: true,
  },
];

/** Frozen MCP projection paths (relative to project root). */
const MCP_TARGET_CONTRACT: ReadonlyArray<{
  id: McpTargetId;
  relativePath: string;
  /** How the projected file is shaped */
  shape: "mcpServers-json" | "servers-json" | "toml-mcp-block";
}> = [
  { id: "mcp-json", relativePath: ".mcp.json", shape: "mcpServers-json" },
  { id: "cursor", relativePath: ".cursor/mcp.json", shape: "mcpServers-json" },
  { id: "vscode", relativePath: ".vscode/mcp.json", shape: "servers-json" },
  { id: "grok", relativePath: ".grok/config.toml", shape: "toml-mcp-block" },
  {
    id: "codex-fragment",
    relativePath: "agents/mcp.codex.toml",
    shape: "toml-mcp-block",
  },
];

const SAMPLE_CATALOG = `{
  "mcpServers": {
    "demo": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "."],
      "env": { "TOKEN": "\${DEMO_TOKEN}" }
    },
    "remote": {
      "url": "https://mcp.example.com/mcp",
      "headers": { "Authorization": "Bearer \${MCP_TOKEN}" }
    }
  }
}
`;

function adapterFields(a: AgentAdapter) {
  return {
    id: a.id,
    projectSkills: a.projectSkills,
    globalSkills: a.globalSkills,
    shellFile: a.shellFile,
    readsAgentsMd: a.readsAgentsMd,
  };
}

describe("skill adapter registry contract", () => {
  it("covers every registered adapter exactly once", () => {
    const contractIds = SKILL_ADAPTER_CONTRACT.map((c) => c.id).sort();
    const registryIds = Object.keys(AGENTS).sort();
    assert.deepEqual(
      registryIds,
      contractIds,
      "AGENTS keys and SKILL_ADAPTER_CONTRACT ids must match — update both when adding an adapter",
    );
  });

  it("matches registry fields for every adapter", () => {
    for (const expected of SKILL_ADAPTER_CONTRACT) {
      const actual = AGENTS[expected.id];
      assert.ok(actual, `missing adapter ${expected.id}`);
      assert.deepEqual(
        adapterFields(actual!),
        {
          id: expected.id,
          projectSkills: expected.projectSkills,
          globalSkills: expected.globalSkills,
          shellFile: expected.shellFile,
          readsAgentsMd: expected.readsAgentsMd,
        },
        `contract drift for ${expected.id}`,
      );
      // key and id field stay aligned
      assert.equal(actual!.id, expected.id);
    }
  });

  it("DEFAULT_ADAPTERS all resolve and stay stable", () => {
    assert.deepEqual([...DEFAULT_ADAPTERS].sort(), [
      "claude-code",
      "codex",
      "cursor",
      "gemini-cli",
      "grok",
      "universal",
    ]);
    for (const id of DEFAULT_ADAPTERS) {
      assert.equal(resolveAgent(id).id, id);
    }
  });

  it("listAgents returns every contract id sorted by id", () => {
    const listed = listAgents().map((a) => a.id);
    const expected = SKILL_ADAPTER_CONTRACT.map((c) => c.id).sort((a, b) =>
      a.localeCompare(b),
    );
    assert.deepEqual(listed, expected);
  });

  it("project skill paths are relative (no absolute / leading ~)", () => {
    for (const c of SKILL_ADAPTER_CONTRACT) {
      assert.ok(
        !path.isAbsolute(c.projectSkills),
        `${c.id} projectSkills must be relative`,
      );
      assert.ok(
        !c.projectSkills.startsWith("~"),
        `${c.id} projectSkills must not use ~`,
      );
      if (c.globalSkills) {
        assert.ok(
          !path.isAbsolute(c.globalSkills),
          `${c.id} globalSkills is under homedir, not absolute`,
        );
      }
    }
  });
});

describe("MCP target path contract", () => {
  it("covers every default MCP target exactly once", () => {
    assert.deepEqual(
      DEFAULT_MCP_TARGETS.slice().sort(),
      MCP_TARGET_CONTRACT.map((c) => c.id).sort(),
    );
  });

  it("resolveMcpTargets matches frozen relative paths", () => {
    const cwd = "/tmp/agnes-conformance-root";
    const resolved = resolveMcpTargets(
      cwd,
      MCP_TARGET_CONTRACT.map((c) => c.id),
    );
    assert.equal(resolved.length, MCP_TARGET_CONTRACT.length);
    for (const c of MCP_TARGET_CONTRACT) {
      const hit = resolved.find((r) => r.id === c.id);
      assert.ok(hit, c.id);
      assert.equal(hit!.path, path.join(cwd, c.relativePath));
    }
  });
});

describe("skill adapter projection (integration)", () => {
  let tmp: string;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-conform-skills-"));
    const skillsDir = path.join(tmp, "agents", "skills", "probe");
    fs.mkdirSync(skillsDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillsDir, "SKILL.md"),
      `---
name: probe
description: Conformance probe skill for adapter path checks.
---

# probe
`,
      "utf8",
    );
    fs.writeFileSync(path.join(tmp, "AGENTS.md"), "# probe\n", "utf8");
    fs.mkdirSync(path.join(tmp, "agents"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "agents", "mcp.json"),
      defaultMcpCatalogSource(),
      "utf8",
    );

    const config: AgnesConfig = {
      ...structuredClone(DEFAULT_CONFIG),
      adapters: Object.keys(AGENTS).sort(),
      method: "copy",
      shells: { claude: true, gemini: true },
      mcp: { sync: false, targets: [...DEFAULT_MCP_TARGETS] },
    };
    writeConfig(tmp, config);

    process.exitCode = 0;
    runSync({ cwd: tmp, method: "copy", noMcp: true });
  });

  after(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("projects the core skill into every unique projectSkills path", () => {
    const unique = [
      ...new Set(SKILL_ADAPTER_CONTRACT.map((c) => c.projectSkills)),
    ].sort();
    for (const rel of unique) {
      const skillMd = path.join(tmp, rel, "probe", "SKILL.md");
      assert.ok(
        fs.existsSync(skillMd),
        `expected skill at ${rel}/probe/SKILL.md`,
      );
      const body = fs.readFileSync(skillMd, "utf8");
      assert.match(body, /^name:\s*probe/m);
    }
  });

  it("writes CLAUDE.md and GEMINI.md shells with agnes markers", () => {
    for (const name of ["CLAUDE.md", "GEMINI.md"] as const) {
      const p = path.join(tmp, name);
      assert.ok(fs.existsSync(p), name);
      const text = fs.readFileSync(p, "utf8");
      assert.match(text, /<!-- agnes:shell:start -->/);
      assert.match(text, /<!-- agnes:shell:end -->/);
      assert.match(text, /@AGENTS\.md/);
    }
  });

  it("registry shellFile names match the shells sync actually emits", () => {
    // Sync is driven by config.shells, not agent.shellFile — keep them aligned.
    const shellFiles = SKILL_ADAPTER_CONTRACT.map((c) => c.shellFile).filter(
      (s): s is string => Boolean(s),
    );
    assert.deepEqual([...new Set(shellFiles)].sort(), [
      "CLAUDE.md",
      "GEMINI.md",
    ]);
  });
});

describe("MCP projection shapes (integration)", () => {
  let tmp: string;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-conform-mcp-"));
    fs.mkdirSync(path.join(tmp, "agents"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "agents", "mcp.json"),
      SAMPLE_CATALOG,
      "utf8",
    );
    const config: AgnesConfig = {
      ...structuredClone(DEFAULT_CONFIG),
      adapters: ["universal"],
      mcp: { sync: true, targets: [...DEFAULT_MCP_TARGETS] },
    };
    const { results } = syncMcp({ cwd: tmp, config });
    assert.ok(results.every((r) => r.ok));
    assert.equal(results.length, MCP_TARGET_CONTRACT.length);
  });

  after(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  for (const c of MCP_TARGET_CONTRACT) {
    it(`${c.id} → ${c.relativePath} (${c.shape})`, () => {
      const full = path.join(tmp, c.relativePath);
      assert.ok(fs.existsSync(full), c.relativePath);
      const text = fs.readFileSync(full, "utf8");

      if (c.shape === "mcpServers-json") {
        const doc = JSON.parse(text) as {
          mcpServers: Record<string, { command?: string; url?: string }>;
        };
        assert.ok(doc.mcpServers);
        assert.equal(doc.mcpServers.demo?.command, "npx");
        assert.equal(doc.mcpServers.remote?.url, "https://mcp.example.com/mcp");
        assert.equal(
          (doc as { servers?: unknown }).servers,
          undefined,
          "standard MCP JSON must not use servers key",
        );
      } else if (c.shape === "servers-json") {
        const doc = JSON.parse(text) as {
          servers: Record<string, { type: string; command?: string; url?: string }>;
        };
        assert.ok(doc.servers);
        assert.equal(doc.servers.demo?.type, "stdio");
        assert.equal(doc.servers.demo?.command, "npx");
        assert.equal(doc.servers.remote?.type, "http");
        assert.equal(doc.servers.remote?.url, "https://mcp.example.com/mcp");
        assert.equal(
          (doc as { mcpServers?: unknown }).mcpServers,
          undefined,
          "VS Code MCP must use servers, not mcpServers",
        );
      } else {
        assert.match(text, /# >>> agnes:mcp:start/);
        assert.match(text, /# <<< agnes:mcp:end/);
        assert.match(text, /\[mcp_servers\.demo\]/);
        assert.match(text, /command = "npx"/);
        assert.match(text, /\[mcp_servers\.remote\]/);
        assert.match(text, /url = "https:\/\/mcp\.example\.com\/mcp"/);
      }
    });
  }
});
