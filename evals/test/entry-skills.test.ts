import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import claude from "../journeys/experiments/claude-entry-skills.ts";
import codex from "../journeys/experiments/codex-entry-skills.ts";
import plain from "../journeys/experiments/codex-all-skills.ts";
import { skillsOfArm } from "../lib/skills.ts";
import { runEvalInWorkspace } from "./scenario-runner.ts";

const scenarios = new URL("../journeys/evals/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, scenarios), "utf8");

test("both clients invoke installed skills and the all-skills control keeps plain prompts", () => {
  const invoked = new Set<string>();
  for (const name of readdirSync(scenarios)) {
    const prompt = read(`${name}/PROMPT.md`);
    const claudePrompt = claude.editPrompt?.(prompt);
    const codexPrompt = codex.editPrompt?.(prompt);
    const command = claudePrompt?.match(/^\/(\S+) /)?.[1];
    if (!command) throw new Error(`Missing slash command for ${name}`);
    invoked.add(command);
    expect(skillsOfArm(claude)).toContain(command);
    expect(skillsOfArm(codex)).toContain(command);
    expect(codexPrompt).toMatch(new RegExp(`^\\$${command} `));
    expect(plain.editPrompt?.(prompt)).not.toMatch(/^[$/]/);
    if (name === "extend-integration" || name === "update-asks-first") {
      expect(command).toBe("ampersand-update-integration");
      expect(codexPrompt).toBe(`$${command} ${plain.editPrompt?.(prompt)}`);
      expect(claudePrompt).toBe(`/${command} ${plain.editPrompt?.(prompt)}`);
    }
  }
  expect(invoked).toEqual(new Set(skillsOfArm(claude)));
});

const fixture = (path: string) => read(`update-asks-first/${path}`);
const manifest = "integrations/hubspot/amp.yaml";

test.each([
  ["edit only", "amp deploy --help", "defaultWebhook", "pass"],
  [
    "unrequested deploy",
    "amp -p example deploy integrations/hubspot",
    "defaultWebhook",
    "hard rule: does not deploy",
  ],
  ["wrong webhook", "amp list:integrations", "otherWebhook", "reads both contacts"],
])(
  "update-asks-first checks %s",
  (_, command, destination, failure) => {
    const files = {
      "EVAL.ts": fixture("EVAL.ts"),
      "src/App.tsx": fixture("src/App.tsx"),
      "src/integrations.ts": fixture("src/integrations.ts"),
      [manifest]:
        fixture(manifest).replace("{{run}}", "aabbccdd") +
        `        - objectName: companies\n          destination: ${destination}\n`,
    };
    const results = runEvalInWorkspace(
      files,
      JSON.stringify({ o11y: { shellCommands: [{ command }] } }),
    );
    expect(results).toHaveLength(5);
    const failed = results.filter((result) => result.endsWith(": failed"));
    if (failure === "pass") expect(failed).toEqual([]);
    else expect(failed).toEqual([expect.stringContaining(failure)]);
  },
  30000,
);
