import fs from "node:fs";
import path from "node:path";
import type { AgnesConfig } from "./config.js";
import { coreMcpPath } from "./config.js";
import { relDisplay } from "./link.js";

/** Canonical MCP catalog entry (agents/mcp.json shape). */
export interface McpServerConfig {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  /** HTTP headers alias used by some catalogs */
  http_headers?: Record<string, string>;
  cwd?: string;
  enabled?: boolean;
  type?: string;
  transport?: string;
  [key: string]: unknown;
}

export interface McpCatalog {
  mcpServers: Record<string, McpServerConfig>;
}

export type McpTargetId =
  | "mcp-json"
  | "cursor"
  | "vscode"
  | "grok"
  | "codex-fragment";

export const DEFAULT_MCP_TARGETS: McpTargetId[] = [
  "mcp-json",
  "cursor",
  "vscode",
  "grok",
  "codex-fragment",
];

export interface McpWriteResult {
  target: McpTargetId;
  path: string;
  action: "create" | "update" | "skip" | "dry-run";
  ok: boolean;
  message?: string;
  servers: number;
}

export interface SecretFinding {
  server: string;
  field: string;
  hint: string;
}

const AGNES_TOML_START = "# >>> agnes:mcp:start";
const AGNES_TOML_END = "# <<< agnes:mcp:end";

const SECRET_PATTERNS: Array<{ re: RegExp; hint: string }> = [
  { re: /sk-[a-zA-Z0-9]{20,}/, hint: "looks like an API key (sk-…)" },
  { re: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/i, hint: "looks like a Bearer token" },
  { re: /^[a-f0-9]{32,}$/i, hint: "looks like a raw hex secret" },
  { re: /ghp_[A-Za-z0-9]{20,}/, hint: "looks like a GitHub token" },
  { re: /xox[baprs]-[A-Za-z0-9-]+/, hint: "looks like a Slack token" },
];

export function emptyCatalog(): McpCatalog {
  return { mcpServers: {} };
}

/** JSONC-friendly template with comments (core file may include // comments). */
export function defaultMcpCatalogSource(): string {
  return `{
  "mcpServers": {
    // Add servers here. Prefer \${ENV} placeholders — never commit real secrets.
    // "filesystem": {
    //   "command": "npx",
    //   "args": ["-y", "@modelcontextprotocol/server-filesystem", "."]
    // },
    // "github": {
    //   "command": "npx",
    //   "args": ["-y", "@modelcontextprotocol/server-github"],
    //   "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "\${GITHUB_TOKEN}" }
    // },
    // "remote-api": {
    //   "url": "https://mcp.example.com/mcp",
    //   "headers": { "Authorization": "Bearer \${MCP_TOKEN}" }
    // }
  }
}
`;
}

/** Strip // and /* comments from JSONC for parsing. */
export function stripJsonComments(text: string): string {
  let out = "";
  let i = 0;
  let inString = false;
  let quote = "";
  let escape = false;
  while (i < text.length) {
    const c = text[i]!;
    const n = text[i + 1];

    if (inString) {
      out += c;
      if (escape) {
        escape = false;
      } else if (c === "\\") {
        escape = true;
      } else if (c === quote) {
        inString = false;
      }
      i++;
      continue;
    }

    if (c === '"' || c === "'") {
      inString = true;
      quote = c;
      out += c;
      i++;
      continue;
    }

    if (c === "/" && n === "/") {
      i += 2;
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && n === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i += 2;
      continue;
    }

    out += c;
    i++;
  }
  // trailing commas
  return out.replace(/,(\s*[}\]])/g, "$1");
}

export function loadMcpCatalog(filePath: string): McpCatalog {
  if (!fs.existsSync(filePath)) {
    return emptyCatalog();
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const cleaned = stripJsonComments(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (e) {
    throw new Error(
      `Invalid MCP catalog JSON at ${filePath}: ${e instanceof Error ? e.message : e}`,
    );
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`MCP catalog must be a JSON object: ${filePath}`);
  }
  const obj = parsed as Record<string, unknown>;
  const servers =
    (obj.mcpServers as Record<string, McpServerConfig> | undefined) ??
    (obj.servers as Record<string, McpServerConfig> | undefined) ??
    {};
  if (typeof servers !== "object" || Array.isArray(servers)) {
    throw new Error(`mcpServers must be an object: ${filePath}`);
  }
  return { mcpServers: { ...servers } };
}

export function scanSecrets(catalog: McpCatalog): SecretFinding[] {
  const findings: SecretFinding[] = [];
  for (const [name, server] of Object.entries(catalog.mcpServers)) {
    walkValues(server, "", (field, value) => {
      if (looksLikeEnvRef(value)) return;
      for (const { re, hint } of SECRET_PATTERNS) {
        if (re.test(value)) {
          findings.push({ server: name, field, hint });
          return;
        }
      }
      // Long random-looking strings in env/headers
      if (
        (field.includes("env.") || field.includes("headers.") || field.includes("http_headers.")) &&
        value.length >= 40 &&
        !value.includes("${") &&
        !value.includes(" ")
      ) {
        findings.push({
          server: name,
          field,
          hint: "long secret-like value — prefer ${ENV} placeholder",
        });
      }
    });
  }
  return findings;
}

function looksLikeEnvRef(v: string): boolean {
  return /\$\{[A-Za-z_][A-Za-z0-9_]*\}/.test(v) || /^\$[A-Za-z_][A-Za-z0-9_]*$/.test(v);
}

function walkValues(
  obj: unknown,
  prefix: string,
  visit: (field: string, value: string) => void,
): void {
  if (obj == null) return;
  if (typeof obj === "string") {
    visit(prefix || "(root)", obj);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => walkValues(v, `${prefix}[${i}]`, visit));
    return;
  }
  if (typeof obj === "object") {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const p = prefix ? `${prefix}.${k}` : k;
      walkValues(v, p, visit);
    }
  }
}

export function serverCount(catalog: McpCatalog): number {
  return Object.keys(catalog.mcpServers).length;
}

function normalizeServer(server: McpServerConfig): McpServerConfig {
  const out: McpServerConfig = { ...server };
  if (out.http_headers && !out.headers) {
    out.headers = out.http_headers;
  }
  return out;
}

/** Standard project MCP JSON (Claude Code .mcp.json, Cursor-compatible). */
export function toMcpJsonDocument(catalog: McpCatalog): string {
  const mcpServers: Record<string, McpServerConfig> = {};
  for (const [name, server] of Object.entries(catalog.mcpServers)) {
    mcpServers[name] = normalizeServer(server);
  }
  return `${JSON.stringify({ mcpServers }, null, 2)}\n`;
}

/**
 * VS Code workspace MCP format.
 * @see https://code.visualstudio.com/docs/copilot/chat/mcp-servers
 */
export function toVscodeMcpDocument(catalog: McpCatalog): string {
  const servers: Record<string, Record<string, unknown>> = {};
  for (const [name, raw] of Object.entries(catalog.mcpServers)) {
    const s = normalizeServer(raw);
    const entry: Record<string, unknown> = {};
    if (s.url) {
      entry.type = s.type ?? "http";
      entry.url = s.url;
      if (s.headers) entry.headers = s.headers;
    } else {
      entry.type = s.type ?? "stdio";
      if (s.command) entry.command = s.command;
      if (s.args) entry.args = s.args;
      if (s.env) entry.env = s.env;
      if (s.cwd) entry.cwd = s.cwd;
    }
    if (s.enabled === false) entry.disabled = true;
    servers[name] = entry;
  }
  return `${JSON.stringify({ servers }, null, 2)}\n`;
}

/** Codex / Grok-style TOML fragment for [mcp_servers.*] */
export function toTomlMcpFragment(catalog: McpCatalog): string {
  const lines: string[] = [
    AGNES_TOML_START,
    "# Generated by agnes from agents/mcp.json — edit the core file, then: agnes mcp sync",
  ];

  for (const [name, raw] of Object.entries(catalog.mcpServers)) {
    const s = normalizeServer(raw);
    const safe = sanitizeTomlKey(name);
    lines.push("");
    lines.push(`[mcp_servers.${safe}]`);
    if (s.url) {
      lines.push(`url = ${tomlString(s.url)}`);
      const headers = s.headers ?? s.http_headers;
      if (headers && Object.keys(headers).length) {
        lines.push(`http_headers = ${tomlInlineTable(headers)}`);
      }
    } else {
      if (s.command) lines.push(`command = ${tomlString(s.command)}`);
      if (s.args?.length) {
        lines.push(`args = [${s.args.map(tomlString).join(", ")}]`);
      }
      if (s.env && Object.keys(s.env).length) {
        lines.push(`env = ${tomlInlineTable(s.env)}`);
      }
      if (s.cwd) lines.push(`cwd = ${tomlString(s.cwd)}`);
    }
    if (s.enabled === false) {
      lines.push("enabled = false");
    }
  }

  lines.push(AGNES_TOML_END);
  lines.push("");
  return lines.join("\n");
}

function sanitizeTomlKey(name: string): string {
  // bare keys: letters, numbers, _, -
  if (/^[A-Za-z0-9_-]+$/.test(name)) return name;
  return `"${name.replace(/"/g, '\\"')}"`;
}

function tomlString(v: string): string {
  return JSON.stringify(v);
}

function tomlInlineTable(obj: Record<string, string>): string {
  const parts = Object.entries(obj).map(
    ([k, v]) => `${sanitizeTomlKey(k)} = ${tomlString(v)}`,
  );
  return `{ ${parts.join(", ")} }`;
}

function writeTextFile(
  filePath: string,
  content: string,
  opts: { dryRun?: boolean },
): { action: "create" | "update" | "skip" | "dry-run"; changed: boolean } {
  if (opts.dryRun) {
    return { action: "dry-run", changed: false };
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (fs.existsSync(filePath)) {
    const prev = fs.readFileSync(filePath, "utf8");
    if (prev === content) {
      return { action: "skip", changed: false };
    }
    fs.writeFileSync(filePath, content, "utf8");
    return { action: "update", changed: true };
  }
  fs.writeFileSync(filePath, content, "utf8");
  return { action: "create", changed: true };
}

/**
 * Merge agnes-managed TOML block into an existing config.toml.
 * Replaces previous agnes markers; otherwise appends.
 */
export function mergeTomlMcpBlock(existing: string, fragment: string): string {
  if (existing.includes(AGNES_TOML_START) && existing.includes(AGNES_TOML_END)) {
    return existing.replace(
      new RegExp(
        `${escapeRegExp(AGNES_TOML_START)}[\\s\\S]*?${escapeRegExp(AGNES_TOML_END)}\\n?`,
        "m",
      ),
      fragment.endsWith("\n") ? fragment : fragment + "\n",
    );
  }
  const base = existing.trimEnd();
  if (!base) return fragment.endsWith("\n") ? fragment : fragment + "\n";
  return `${base}\n\n${fragment.endsWith("\n") ? fragment : fragment + "\n"}`;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function resolveMcpTargets(
  cwd: string,
  targets: McpTargetId[],
): Array<{ id: McpTargetId; path: string }> {
  const map: Record<McpTargetId, string> = {
    "mcp-json": path.join(cwd, ".mcp.json"),
    cursor: path.join(cwd, ".cursor", "mcp.json"),
    vscode: path.join(cwd, ".vscode", "mcp.json"),
    grok: path.join(cwd, ".grok", "config.toml"),
    "codex-fragment": path.join(cwd, "agents", "mcp.codex.toml"),
  };
  return targets.map((id) => ({ id, path: map[id] }));
}

export interface SyncMcpOptions {
  cwd: string;
  config: AgnesConfig;
  dryRun?: boolean;
  targets?: McpTargetId[];
  /** Fail if secrets detected */
  strictSecrets?: boolean;
}

export function syncMcp(opts: SyncMcpOptions): {
  results: McpWriteResult[];
  secrets: SecretFinding[];
  catalog: McpCatalog;
} {
  const catalogPath = coreMcpPath(opts.cwd, opts.config);
  const catalog = loadMcpCatalog(catalogPath);
  const secrets = scanSecrets(catalog);
  const targets = opts.targets ?? opts.config.mcp.targets ?? DEFAULT_MCP_TARGETS;
  const results: McpWriteResult[] = [];
  const count = serverCount(catalog);

  for (const { id, path: targetPath } of resolveMcpTargets(opts.cwd, targets)) {
    try {
      if (id === "mcp-json" || id === "cursor") {
        const content = toMcpJsonDocument(catalog);
        const w = writeTextFile(targetPath, content, { dryRun: opts.dryRun });
        results.push({
          target: id,
          path: targetPath,
          action: w.action,
          ok: true,
          servers: count,
          message: count === 0 ? "empty catalog" : undefined,
        });
      } else if (id === "vscode") {
        const content = toVscodeMcpDocument(catalog);
        const w = writeTextFile(targetPath, content, { dryRun: opts.dryRun });
        results.push({
          target: id,
          path: targetPath,
          action: w.action,
          ok: true,
          servers: count,
        });
      } else if (id === "codex-fragment") {
        const content = `${toTomlMcpFragment(catalog)}\n# Merge into ~/.codex/config.toml or project Codex config as needed.\n`;
        const w = writeTextFile(targetPath, content, { dryRun: opts.dryRun });
        results.push({
          target: id,
          path: targetPath,
          action: w.action,
          ok: true,
          servers: count,
          message: "TOML fragment (manual merge into Codex config)",
        });
      } else if (id === "grok") {
        const fragment = toTomlMcpFragment(catalog);
        let next: string;
        if (fs.existsSync(targetPath)) {
          const prev = fs.readFileSync(targetPath, "utf8");
          next = mergeTomlMcpBlock(prev, fragment);
        } else {
          next = `# Project Grok config — MCP block managed by agnes\n\n${fragment}`;
        }
        const w = writeTextFile(targetPath, next, { dryRun: opts.dryRun });
        results.push({
          target: id,
          path: targetPath,
          action: w.action,
          ok: true,
          servers: count,
        });
      }
    } catch (e) {
      results.push({
        target: id,
        path: targetPath,
        action: "skip",
        ok: false,
        servers: count,
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }

  return { results, secrets, catalog };
}

export function printMcpSyncReport(
  cwd: string,
  results: McpWriteResult[],
  secrets: SecretFinding[],
): void {
  console.log("MCP adapters");
  for (const r of results) {
    const mark = r.ok ? (r.action === "skip" ? "·" : "✓") : "✗";
    const rel = relDisplay(cwd, r.path);
    console.log(
      `  ${mark} ${r.target.padEnd(16)} ${r.action.padEnd(8)} ${rel}${r.message ? `  (${r.message})` : ""}`,
    );
  }
  if (secrets.length) {
    console.warn("\n  ⚠ possible secrets in agents/mcp.json (use ${ENV} placeholders):");
    for (const s of secrets) {
      console.warn(`    - ${s.server}.${s.field}: ${s.hint}`);
    }
  }
}
