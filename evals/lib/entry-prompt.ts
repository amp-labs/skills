import { readdirSync, readFileSync } from "node:fs";
import type { Agent } from "./models.ts";

const commands: Record<string, string> = {
  "add-install-ui": "ampersand-customize-ui",
  "deploy-integration": "ampersand-cli",
  "extend-integration": "ampersand-update-integration",
  "new-user-own-app": "ampersand-add-integration",
  "new-user-starter": "ampersand-add-integration",
  "not-for-broken-sync": "ampersand-fix-integration",
  "receive-webhooks": "ampersand",
  "returning-add-provider": "ampersand-add-integration",
  "setup-asks-before-deploying": "ampersand-add-integration",
  "update-asks-first": "ampersand-update-integration",
  "write-only": "ampersand-add-integration",
};

export function entryPrompt(agent: Agent): (prompt: string) => string {
  const scenarios = new URL("../journeys/evals/", import.meta.url);
  const byPrompt = new Map<string, string>();
  for (const entry of readdirSync(scenarios, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const command = commands[entry.name];
    if (!command) throw new Error(`Choose an entry command for ${entry.name}`);
    const prompt = readFileSync(new URL(`${entry.name}/PROMPT.md`, scenarios), "utf8");
    if (byPrompt.has(prompt)) throw new Error(`Duplicate journey prompt for ${entry.name}`);
    byPrompt.set(prompt, command);
  }
  return (prompt) => {
    const command = byPrompt.get(prompt);
    if (!command) throw new Error("No entry command for this prompt");
    return `${agent === "codex" ? "$" : "/"}${command} ${prompt}`;
  };
}
