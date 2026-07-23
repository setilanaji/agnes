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
  method?: "symlink" | "copy";
  force?: boolean;
  exampleSkill?: boolean;
  skipSync?: boolean;
}

export function runInit(opts: InitOptions = {}): void {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const existing = loadConfig(cwd);

  if (existing.path && !opts.force) {
    console.error(
      `Config already exists at ${path.relative(cwd, existing.path)}. Use --force to re-init shells only, or edit the file.`,
    );
    process.exitCode = 1;
    return;
  }

  const config: AgnesConfig = {
    ...structuredClone(DEFAULT_CONFIG),
    adapters: opts.adapters?.length ? opts.adapters : [...DEFAULT_ADAPTERS],
    method: opts.method ?? "symlink",
  };

  const configPath = writeConfig(cwd, config);
  console.log(`✓ wrote ${path.relative(cwd, configPath)}`);

  const skillsDir = path.resolve(cwd, config.core.skills);
  fs.mkdirSync(skillsDir, { recursive: true });
  console.log(`✓ skills core: ${config.core.skills}/`);

  const agents = ensureAgentsMd(cwd, config);
  console.log(
    agents.created
      ? `✓ created ${config.core.agentsMd}`
      : `· kept existing ${config.core.agentsMd}`,
  );

  const mcpPath = path.resolve(cwd, config.core.mcp);
  const mcpExisted = fs.existsSync(mcpPath);
  ensureMcpCatalog(cwd, config);
  console.log(
    mcpExisted
      ? `· kept existing ${config.core.mcp}`
      : `✓ created ${config.core.mcp}`,
  );

  if (opts.exampleSkill !== false) {
    const exampleName = "hello-agnes";
    const examplePath = path.join(skillsDir, exampleName);
    if (!fs.existsSync(examplePath)) {
      createSkillDir(
        skillsDir,
        exampleName,
        "Demo portable skill created by agnes init. Use when verifying agnes sync or learning the Agent Skills layout.",
        { withScripts: true },
      );
      console.log(`✓ example skill: ${config.core.skills}/${exampleName}/`);
    }
  }

  // Gitignore vendor skill trees that are pure adapters (optional note in .gitignore)
  appendGitignoreHint(cwd);

  if (!opts.skipSync) {
    console.log("");
    runSync({ cwd, force: opts.force });
  }

  console.log(`
Done. Vendor-agnostic layout:

  ${config.core.agentsMd}          ambient guidance (edit this)
  ${config.core.skills}/     portable skills (edit these)
  ${config.core.mcp}       MCP catalog (no secrets)
  agnes.yaml             adapter list + sync method

Next:
  agnes skill new <name>   add a skill
  agnes sync               re-project core → vendor paths
  agnes validate           check SKILL.md against agentskills.io rules
  agnes status             see what is wired
`);
}

function appendGitignoreHint(cwd: string): void {
  const gi = path.join(cwd, ".gitignore");
  const marker = "# agnes: vendor skill adapters are symlinks/copies — prefer editing agents/skills";
  const block = `
${marker}
# Uncomment if you use copy mode and do not want vendor trees in git:
# .claude/skills/
# .cursor/skills/
# .grok/skills/
`;
  if (!fs.existsSync(gi)) {
    fs.writeFileSync(gi, block.trimStart() + "\n", "utf8");
    return;
  }
  const cur = fs.readFileSync(gi, "utf8");
  if (cur.includes("agnes: vendor skill")) return;
  fs.appendFileSync(gi, "\n" + block, "utf8");
}
