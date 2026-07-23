import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  loadMcpCatalog,
  scanSecrets,
  toMcpJsonDocument,
  toVscodeMcpDocument,
  toTomlMcpFragment,
  mergeTomlMcpBlock,
  stripJsonComments,
  syncMcp,
} from "../src/core/mcp.ts";
import { DEFAULT_CONFIG } from "../src/core/config.ts";
import { runInit } from "../src/commands/init.ts";

describe("stripJsonComments", () => {
  it("removes line comments and trailing commas", () => {
    const raw = `{
      // comment
      "mcpServers": {
        "a": { "command": "npx" },
      }
    }`;
    const cleaned = stripJsonComments(raw);
    const obj = JSON.parse(cleaned) as { mcpServers: { a: { command: string } } };
    assert.equal(obj.mcpServers.a.command, "npx");
  });
});

describe("MCP convert", () => {
  const catalog = {
    mcpServers: {
      github: {
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-github"],
        env: { GITHUB_PERSONAL_ACCESS_TOKEN: "${GITHUB_TOKEN}" },
      },
      remote: {
        url: "https://mcp.example.com/mcp",
        headers: { Authorization: "Bearer ${MCP_TOKEN}" },
      },
    },
  };

  it("writes standard mcp JSON", () => {
    const doc = JSON.parse(toMcpJsonDocument(catalog)) as typeof catalog;
    assert.equal(doc.mcpServers.github.command, "npx");
    assert.equal(doc.mcpServers.remote.url, "https://mcp.example.com/mcp");
  });

  it("writes vscode servers format", () => {
    const doc = JSON.parse(toVscodeMcpDocument(catalog)) as {
      servers: Record<string, { type: string; command?: string; url?: string }>;
    };
    assert.equal(doc.servers.github.type, "stdio");
    assert.equal(doc.servers.github.command, "npx");
    assert.equal(doc.servers.remote.type, "http");
    assert.equal(doc.servers.remote.url, "https://mcp.example.com/mcp");
  });

  it("writes toml fragment with markers", () => {
    const toml = toTomlMcpFragment(catalog);
    assert.match(toml, />>> agnes:mcp:start/);
    assert.match(toml, /\[mcp_servers\.github\]/);
    assert.match(toml, /command = "npx"/);
    assert.match(toml, /url = "https:\/\/mcp\.example\.com\/mcp"/);
  });

  it("merges toml block idempotently", () => {
    const frag = toTomlMcpFragment(catalog);
    const once = mergeTomlMcpBlock("# other\n", frag);
    const twice = mergeTomlMcpBlock(once, frag);
    assert.equal(
      once.split(">>> agnes:mcp:start").length,
      twice.split(">>> agnes:mcp:start").length,
    );
  });

  it("flags secret-like values", () => {
    const findings = scanSecrets({
      mcpServers: {
        bad: {
          env: {
            TOKEN: "sk-abcdefghijklmnopqrstuvwxyz012345",
          },
        },
        ok: {
          env: { TOKEN: "${GITHUB_TOKEN}" },
        },
      },
    });
    assert.ok(findings.some((f) => f.server === "bad"));
    assert.ok(!findings.some((f) => f.server === "ok"));
  });
});

describe("MCP sync integration", () => {
  let tmp: string;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agnes-mcp-"));
  });

  after(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("projects catalog into vendor paths", () => {
    runInit({
      cwd: tmp,
      exampleSkill: false,
      method: "symlink",
      adapters: ["universal", "claude-code"],
    });

    const catalogPath = path.join(tmp, "agents/mcp.json");
    fs.writeFileSync(
      catalogPath,
      JSON.stringify(
        {
          mcpServers: {
            filesystem: {
              command: "npx",
              args: ["-y", "@modelcontextprotocol/server-filesystem", "."],
            },
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    const config = {
      ...structuredClone(DEFAULT_CONFIG),
      mcp: {
        sync: true,
        targets: ["mcp-json", "cursor", "vscode", "grok", "codex-fragment"] as const,
      },
    };

    // widen type for syncMcp
    const { results, secrets } = syncMcp({
      cwd: tmp,
      config: {
        ...config,
        mcp: { sync: true, targets: [...config.mcp.targets] },
      },
    });

    assert.equal(secrets.length, 0);
    assert.ok(results.every((r) => r.ok));
    assert.ok(fs.existsSync(path.join(tmp, ".mcp.json")));
    assert.ok(fs.existsSync(path.join(tmp, ".cursor/mcp.json")));
    assert.ok(fs.existsSync(path.join(tmp, ".vscode/mcp.json")));
    assert.ok(fs.existsSync(path.join(tmp, ".grok/config.toml")));
    assert.ok(fs.existsSync(path.join(tmp, "agents/mcp.codex.toml")));

    const rootMcp = loadMcpCatalog(path.join(tmp, ".mcp.json"));
    assert.equal(rootMcp.mcpServers.filesystem?.command, "npx");

    const grok = fs.readFileSync(path.join(tmp, ".grok/config.toml"), "utf8");
    assert.match(grok, /\[mcp_servers\.filesystem\]/);
  });
});
