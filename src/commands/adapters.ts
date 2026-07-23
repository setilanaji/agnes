import { listAgents, DEFAULT_ADAPTERS } from "../core/agents.js";

export function runAdaptersList(): void {
  console.log("agnes adapters\n");
  console.log(
    "id".padEnd(18) +
      "project skills".padEnd(28) +
      "AGENTS.md".padEnd(10) +
      "shell",
  );
  console.log("-".repeat(72));
  for (const a of listAgents()) {
    console.log(
      a.id.padEnd(18) +
        a.projectSkills.padEnd(28) +
        (a.readsAgentsMd ? "yes" : "no").padEnd(10) +
        (a.shellFile ?? "—"),
    );
  }
  console.log(`\nDefault adapters for agnes init: ${DEFAULT_ADAPTERS.join(", ")}`);
  console.log("Configure in agnes.yaml → adapters: [...]");
}
