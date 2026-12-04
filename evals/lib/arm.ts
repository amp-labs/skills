import { randomBytes } from "node:crypto";
import type { EvalFixture, EvalRunData, ExperimentConfig } from "@vercel/agent-eval";
import { installAmp } from "./amp.ts";
import {
  type Agent,
  effortFromEnvironment,
  modelsByAgent,
  projectSkillsDirByAgent,
} from "./models.ts";
import {
  evalProject,
  expectDeployedThenDelete,
  integrationsConfirmedDeployedIn,
  runIdPlaceholder,
} from "./project.ts";
import { skillFiles } from "./skills.ts";

const scenariosBySkill: Record<string, string[]> = {
  "amp-cli": ["deploy-integration"],
  "amp-new-integration": [
    "new-user-starter",
    "new-user-own-app",
    "returning-add-provider",
    "write-only",
    "not-for-broken-sync",
  ],
};

const expectRunIntegrationsDeployedThenDelete = (fixture: EvalFixture, run: EvalRunData) =>
  expectDeployedThenDelete(integrationsConfirmedDeployedIn(fixture.path, run.transcript));

const projectChecksByScenario: Record<
  string,
  (fixture: EvalFixture, run: EvalRunData) => Promise<void>
> = {
  "deploy-integration": expectRunIntegrationsDeployedThenDelete,
  "new-user-starter": expectRunIntegrationsDeployedThenDelete,
  "new-user-own-app": expectRunIntegrationsDeployedThenDelete,
  "returning-add-provider": expectRunIntegrationsDeployedThenDelete,
  "write-only": expectRunIntegrationsDeployedThenDelete,
};

const giveIntegrationsRunUniqueNames = `node -e '
const fs = require("fs"), path = require("path");
const id = require("crypto").randomBytes(4).toString("hex");
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory() && e.name !== "node_modules" && e.name !== ".git") walk(p);
  else if (e.name === "amp.yaml") fs.writeFileSync(p, fs.readFileSync(p, "utf8").replaceAll("${runIdPlaceholder}", id));
});
walk(".");'`;

const foldSetupIntoBaselineCommit = "git add -A\ngit commit -q --amend --no-edit";

export function arm(agent: Agent, skills: string[]): ExperimentConfig {
  const effort = effortFromEnvironment();
  return {
    agent,
    model:
      agent === "codex"
        ? modelsByAgent.codex.map((model) => `${model}?reasoningEffort=${effort}`)
        : modelsByAgent[agent],
    agentOptions: agent === "claude-code" ? { effort } : undefined,
    sandbox: "docker",
    runs: 3,
    earlyExit: false,
    copyFiles: "changed",
    timeout: 600,
    evals: skills.length > 0 ? skills.flatMap((skill) => scenariosBySkill[skill] ?? []) : undefined,
    agentEnv: process.env.AMP_API_KEY ? { AMP_API_KEY: process.env.AMP_API_KEY } : undefined,
    editPrompt: (prompt) =>
      prompt
        .replaceAll("{{project}}", evalProject ?? "{{project}}")
        .replaceAll(runIdPlaceholder, randomBytes(4).toString("hex")),
    setup: async (sandbox) => {
      await installAmp(sandbox);
      if (skills.length > 0)
        await sandbox.writeFiles(skillFiles(skills, projectSkillsDirByAgent[agent]));
      const prepared = await sandbox.runCommand("bash", [
        "-c",
        ["set -e", giveIntegrationsRunUniqueNames, foldSetupIntoBaselineCommit].join("\n"),
      ]);
      if (prepared.exitCode !== 0)
        throw new Error(`preparing the workspace failed: ${prepared.stderr}`);
    },
    onRunComplete: async ({ fixture, runData }) => {
      await projectChecksByScenario[fixture.name]?.(fixture, runData);
    },
  };
}
