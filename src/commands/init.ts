import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CONFIG,
  writeConfig,
  type AgnesConfig,
  loadConfig,
} from "../core/config.js";
import { createSkillDir } from "../core/skills.js";
import { ensureAgentsMd } from "../core/shells.js";
import { DEFAULT_ADAPTERS } from "../core/agents.js";
import { ensureMcpCatalog } from "./mcp.js";
import { runSync } from "./sync.js";

export interface InitOptions {
  cwd?: string;
  adapters?: string[];
  /** Omit to let agnes pick per platform (copy on Windows, symlink elsewhere). */
  method?: "symlink" | "copy";
  force?: boolean;
  exampleSkill?: boolean;
  skipSync?: boolean;
  dryRun?: boolean;
}

/**
 * Default link method for this platform.
 *
 * Windows is copy: agnes can create symlinks there (developer mode or elevated),
 * but a repo whose vendor trees are committed symlinks clones broken on Windows
 * machines without developer mode. Copy is the portable committed artifact.
 */
export function defaultMethod(platform: string = process.platform): "symlink" | "copy" {
  return platform === "win32" ? "copy" : "symlink";
}

export function runInit(opts: InitOptions = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const existing = loadConfig(cwd);
  const dry = opts.dryRun === true;

  if (existing.path && !opts.force) {
    console.error(
      `Config already exists at ${path.relative(cwd, existing.path)}. Use --force to re-init shells only, or edit the file.`,
    );
    process.exitCode = 1;
    return;
  }

  const method = opts.method ?? defaultMethod();
  const config: AgnesConfig = {
    ...structuredClone(DEFAULT_CONFIG),
    adapters: opts.adapters?.length ? opts.adapters : [...DEFAULT_ADAPTERS],
    method,
  };

  if (dry) {
    console.log("agnes init --dry-run  (no files will be written)\n");
  }
  if (!opts.method && method === "copy") {
    console.log(
      `· method: copy (Windows default — committed symlinks do not survive a Windows clone; pass --method symlink to override)\n`,
    );
  }

  // agnes.yaml
  if (dry) {
    console.log(`  would write agnes.yaml  (method=${method}, ${config.adapters.length} adapter(s))`);
  } else {
    const configPath = writeConfig(cwd, config);
    console.log(`✓ wrote ${path.relative(cwd, configPath)}`);
  }

  // core skills dir
  const skillsDir = path.resolve(cwd, config.core.skills);
  if (dry) {
    console.log(
      fs.existsSync(skillsDir)
        ? `  would keep existing ${config.core.skills}/`
        : `  would create ${config.core.skills}/`,
    );
  } else {
    fs.mkdirSync(skillsDir, { recursive: true });
    console.log(`✓ skills core: ${config.core.skills}/`);
  }

  // AGENTS.md
  if (dry) {
    const agentsPath = path.resolve(cwd, config.core.agentsMd);
    console.log(
      fs.existsSync(agentsPath)
        ? `  would keep existing ${config.core.agentsMd}`
        : `  would create ${config.core.agentsMd}`,
    );
  } else {
    const agents = ensureAgentsMd(cwd, config);
    console.log(
      agents.created
        ? `✓ created ${config.core.agentsMd}`
        : `· kept existing ${config.core.agentsMd}`,
    );
  }

  // MCP catalog
  const mcpPath = path.resolve(cwd, config.core.mcp);
  const mcpExisted = fs.existsSync(mcpPath);
  if (dry) {
    console.log(
      mcpExisted
        ? `  would keep existing ${config.core.mcp}`
        : `  would create ${config.core.mcp}`,
    );
  } else {
    ensureMcpCatalog(cwd, config);
    console.log(
      mcpExisted
        ? `· kept existing ${config.core.mcp}`
        : `✓ created ${config.core.mcp}`,
    );
  }

  // example skill
  if (opts.exampleSkill !== false) {
    const exampleName = "hello-agnes";
    const examplePath = path.join(skillsDir, exampleName);
    if (!fs.existsSync(examplePath)) {
      if (dry) {
        console.log(`  would create example skill ${config.core.skills}/${exampleName}/`);
      } else {
        createSkillDir(
          skillsDir,
          exampleName,
          "Demo portable skill created by agnes init. Use when verifying agnes sync or learning the Agent Skills layout.",
          { withScripts: true },
        );
        console.log(`✓ example skill: ${config.core.skills}/${exampleName}/`);
      }
    }
  }

  // Gitignore vendor skill trees that are pure adapters (optional note in .gitignore)
  if (dry) {
    if (gitignoreNeedsHint(cwd)) console.log("  would append an agnes note to .gitignore");
  } else {
    appendGitignoreHint(cwd);
  }

  if (!opts.skipSync) {
    console.log("");
    // Pass the in-memory config through: on a dry run agnes.yaml was never
    // written, so runSync would otherwise reload defaults and preview the
    // wrong adapter set.
    runSync({
      cwd,
      force: opts.force,
      dryRun: dry,
      adapters: config.adapters,
      method: config.method,
    });
  }

  if (dry) {
    console.log("\nDry run — nothing was written. Re-run without --dry-run to apply.");
    return;
  }

  console.log(`
Done. Vendor-agnostic layout:

${summaryLine(config.core.agentsMd, "ambient guidance (edit this)")}
${summaryLine(config.core.skills + "/", "portable skills (edit these)")}
${summaryLine(config.core.mcp, "MCP catalog (no secrets)")}
${summaryLine("agnes.yaml", "adapter list + sync method")}

Next:
  agnes skill new <name>   add a skill
  agnes sync               re-project core → vendor paths
  agnes validate           check SKILL.md against agentskills.io rules
  agnes status             see what is wired
`);
}

/** Pad the left column so the descriptions line up regardless of configured paths. */
const SUMMARY_WIDTH = 20;

function summaryLine(left: string, right: string): string {
  return `  ${left.padEnd(SUMMARY_WIDTH)} ${right}`;
}

const GITIGNORE_MARKER = "agnes: vendor skill adapters";

const GITIGNORE_BLOCK = `# ${GITIGNORE_MARKER} are symlinks/copies — prefer editing agents/skills
# Uncomment if you use copy mode and do not want vendor trees in git:
# .claude/skills/
# .cursor/skills/
# .grok/skills/
`;

/** True when .gitignore has no agnes block yet (so init would append one). */
export function gitignoreNeedsHint(cwd: string): boolean {
  const gi = path.join(cwd, ".gitignore");
  if (!fs.existsSync(gi)) return true;
  return !fs.readFileSync(gi, "utf8").includes(GITIGNORE_MARKER);
}

function appendGitignoreHint(cwd: string): void {
  const gi = path.join(cwd, ".gitignore");
  if (!fs.existsSync(gi)) {
    fs.writeFileSync(gi, GITIGNORE_BLOCK, "utf8");
    return;
  }
  const cur = fs.readFileSync(gi, "utf8");
  if (cur.includes(GITIGNORE_MARKER)) return;
  // Exactly one blank line between the existing content and our block,
  // whatever trailing whitespace the file already had.
  fs.writeFileSync(gi, `${cur.replace(/\s*$/, "")}\n\n${GITIGNORE_BLOCK}`, "utf8");
}
