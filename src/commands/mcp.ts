import path from "node:path";
import {
  loadConfig,
  coreMcpPath,
  writeConfig,
  type AgnesConfig,
} from "../core/config.js";
import {
  DEFAULT_MCP_TARGETS,
  loadMcpCatalog,
  scanSecrets,
  serverCount,
  syncMcp,
  printMcpSyncReport,
  type McpTargetId,
  defaultMcpCatalogSource,
} from "../core/mcp.js";
import { relDisplay } from "../core/link.js";
import fs from "node:fs";

export interface McpSyncCliOptions {
  cwd?: string;
  dryRun?: boolean;
  targets?: string[];
  enable?: boolean;
  strictSecrets?: boolean;
}

export function runMcpSync(opts: McpSyncCliOptions = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config, path: configPath } = loadConfig(cwd);

  if (opts.enable && configPath) {
    config.mcp.sync = true;
    // re-write config with sync on
    const raw = fs.readFileSync(configPath, "utf8");
    if (!/mcp:\s*\n\s*sync:\s*true/.test(raw)) {
      // merge via writeConfig would drop comments — patch simply
      if (raw.includes("sync: false")) {
        fs.writeFileSync(configPath, raw.replace("sync: false", "sync: true"), "utf8");
      }
    }
  }

  const targets = (opts.targets as McpTargetId[] | undefined) ?? undefined;
  const catalogPath = coreMcpPath(cwd, config);

  if (!fs.existsSync(catalogPath)) {
    fs.mkdirSync(path.dirname(catalogPath), { recursive: true });
    fs.writeFileSync(catalogPath, defaultMcpCatalogSource(), "utf8");
    console.log(`✓ created ${relDisplay(cwd, catalogPath)}`);
  }

  console.log(
    `agnes mcp sync  core=${relDisplay(cwd, catalogPath)}${opts.dryRun ? "  (dry-run)" : ""}`,
  );

  const { results, secrets, catalog } = syncMcp({
    cwd,
    config,
    dryRun: opts.dryRun,
    targets,
    strictSecrets: opts.strictSecrets,
  });

  console.log(`  servers: ${serverCount(catalog)}`);
  printMcpSyncReport(cwd, results, secrets);

  const failed = results.filter((r) => !r.ok);
  if (failed.length || (opts.strictSecrets && secrets.length)) {
    process.exitCode = 1;
    if (opts.strictSecrets && secrets.length) {
      console.error("\nstrict: refusing to sync with secret-like values in catalog");
    }
  } else {
    console.log("\nmcp sync complete");
  }
}

export function runMcpStatus(opts: { cwd?: string } = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config } = loadConfig(cwd);
  const catalogPath = coreMcpPath(cwd, config);

  console.log("agnes mcp status\n");
  console.log(`  core:   ${exists(catalogPath)} ${relDisplay(cwd, catalogPath)}`);
  console.log(`  sync:   ${config.mcp.sync ? "enabled" : "disabled"} (agnes.yaml mcp.sync)`);

  let catalog;
  try {
    catalog = loadMcpCatalog(catalogPath);
  } catch (e) {
    console.error(`  error: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
    return;
  }

  const names = Object.keys(catalog.mcpServers);
  console.log(`  servers (${names.length}): ${names.length ? names.join(", ") : "(none)"}`);

  const secrets = scanSecrets(catalog);
  if (secrets.length) {
    console.warn(`  secrets: ${secrets.length} warning(s)`);
    for (const s of secrets) {
      console.warn(`    - ${s.server}.${s.field}: ${s.hint}`);
    }
  } else {
    console.log("  secrets: none detected");
  }

  console.log("\n  projected targets:");
  const targets = config.mcp.targets ?? DEFAULT_MCP_TARGETS;
  for (const id of targets) {
    const p = targetPath(cwd, id);
    console.log(`    ${exists(p)} ${id.padEnd(16)} ${relDisplay(cwd, p)}`);
  }
}

export function runMcpEnable(opts: { cwd?: string } = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const { config, path: configPath } = loadConfig(cwd);
  config.mcp.sync = true;
  if (!config.mcp.targets?.length) {
    config.mcp.targets = [...DEFAULT_MCP_TARGETS];
  }
  const out = writeConfig(cwd, config, configPath ? path.basename(configPath) : "agnes.yaml");
  console.log(`✓ mcp.sync = true in ${relDisplay(cwd, out)}`);
  console.log("  run: agnes mcp sync");
}

function exists(p: string): string {
  return fs.existsSync(p) ? "✓" : "·";
}

function targetPath(cwd: string, id: McpTargetId): string {
  switch (id) {
    case "mcp-json":
      return path.join(cwd, ".mcp.json");
    case "cursor":
      return path.join(cwd, ".cursor", "mcp.json");
    case "vscode":
      return path.join(cwd, ".vscode", "mcp.json");
    case "grok":
      return path.join(cwd, ".grok", "config.toml");
    case "codex-fragment":
      return path.join(cwd, "agents", "mcp.codex.toml");
  }
}

/** Used by init to seed a better default catalog. */
export function ensureMcpCatalog(cwd: string, config: AgnesConfig): void {
  const p = coreMcpPath(cwd, config);
  if (!fs.existsSync(p)) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, defaultMcpCatalogSource(), "utf8");
  }
}
