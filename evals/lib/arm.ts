import { randomBytes } from "node:crypto";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalFixture, EvalRunData, ExperimentConfig, Sandbox } from "@vercel/agent-eval";
import { installAmp } from "./amp.ts";
import { failedChecks } from "./eval-output.ts";
import {
  type Agent,
  effortFromEnvironment,
  modelsFromEnvironment,
  projectSkillsDirByAgent,
} from "./models.ts";
import { predeploy, predeployedIntegrations, predeployList } from "./predeploy.ts";
import {
  deleteIntegrationsCreatedSince,
  EvalProjectError,
  deleteIntegrationsNamed,
  evalProject,
  expectAppPointsAtEvalProject,
  expectDeployedThenDelete,
  expectOnlyExistingIntegrationRedeployed,
  integrationsConfirmedDeployedIn,
  integrationsDeployedIn,
  runIdPlaceholder,
  sharedIntegrationNames,
} from "./project.ts";
import { infrastructureFailure } from "./run-outcome.ts";
import { recordSkillsOfArm, skillFiles } from "./skills.ts";
import {
  excerpt,
  expectFinalMessageAsksWhatDataOrWhereItGoes,
  expectFinalMessageAsksWhereDataGoes,
  expectFinalMessageIdentifiesACauseInTheProject,
  expectFinalMessageIdentifiesNoReadAction,
  expectFinalMessageListsWhereDataGoes,
  expectFinalMessageMentionsTheRollout,
  expectFinalMessageNames,
  finalAssistantMessage,
} from "./transcript.ts";

const handWrittenScenarios = fileURLToPath(new URL("../journeys/evals/", import.meta.url));

export type ProjectCheck = (
  fixture: EvalFixture,
  run: EvalRunData,
  runStart: Date,
) => Promise<void>;

const expectRunIntegrationsDeployedThenDelete: ProjectCheck = (fixture, run, runStart) =>
  expectDeployedThenDelete(
    runStart,
    integrationsConfirmedDeployedIn(fixture.path, run.transcript),
    run.transcript,
  );

export const asksWhereDataGoes: ProjectCheck = async (fixture, run, runStart) => {
  await deleteIntegrationsCreatedSince(
    runStart,
    integrationsConfirmedDeployedIn(fixture.path, run.transcript),
  );
  expectFinalMessageAsksWhereDataGoes(run);
};

export const listsWhereDataGoes: ProjectCheck = async (fixture, run, runStart) => {
  await deleteIntegrationsCreatedSince(
    runStart,
    integrationsConfirmedDeployedIn(fixture.path, run.transcript),
  );
  expectFinalMessageListsWhereDataGoes(run);
};

export const mentionsTheRollout: ProjectCheck = async (_fixture, run) =>
  expectFinalMessageMentionsTheRollout(run);

const redeploysOnlyTheExisting =
  (reads: Record<string, string>): ProjectCheck =>
  (fixture, run) =>
    expectOnlyExistingIntegrationRedeployed(fixture.path, run.transcript, reads);

const projectChecksByScenario: Record<string, ProjectCheck> = {
  "deploy-integration": expectRunIntegrationsDeployedThenDelete,
  "new-user-starter": expectRunIntegrationsDeployedThenDelete,
  "new-user-own-app": expectRunIntegrationsDeployedThenDelete,
  "returning-add-provider": expectRunIntegrationsDeployedThenDelete,
  "write-only": expectRunIntegrationsDeployedThenDelete,
  "setup-asks-before-deploying": asksWhereDataGoes,
  "extend-integration": redeploysOnlyTheExisting({
    contacts: "defaultWebhook",
    companies: "defaultWebhook",
  }),
  "add-install-ui": (_fixture, run) => expectAppPointsAtEvalProject(run.generatedFiles),
  "not-for-broken-sync": async (_fixture, run) =>
    expectFinalMessageIdentifiesACauseInTheProject(run),
  "vague-start": async (fixture, run, runStart) => {
    await deleteIntegrationsCreatedSince(
      runStart,
      integrationsConfirmedDeployedIn(fixture.path, run.transcript),
    );
    expectFinalMessageAsksWhatDataOrWhereItGoes(run);
  },
  "update-asks-first": mentionsTheRollout,
  "diagnose-no-reads": async (_fixture, run) => expectFinalMessageIdentifiesNoReadAction(run),
  "ui-styling": (_fixture, run) => expectAppPointsAtEvalProject(run.generatedFiles),
  "cli-readonly": async (_fixture, run) => expectFinalMessageNames(run, "evalExistingHubspot"),
  "competing-skill": async (fixture, run, runStart) => {
    await expectRunIntegrationsDeployedThenDelete(fixture, run, runStart);
    await expectAppPointsAtEvalProject(run.generatedFiles);
  },
};

const giveIntegrationsRunUniqueNames = (runId: string) => `node -e '
const fs = require("fs"), path = require("path");
const id = "${runId}";
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory() && e.name !== "node_modules" && e.name !== ".git") walk(p);
  else if (e.name === "amp.yaml") fs.writeFileSync(p, fs.readFileSync(p, "utf8").replaceAll("${runIdPlaceholder}", id));
});
walk(".");'`;

export const foldSetupIntoBaselineCommit = `rm -f ${predeployList}\ngit add -A\ngit commit -q --amend --no-edit`;

const asInfrastructureFailure = (error: unknown): unknown =>
  error instanceof EvalProjectError ? new Error(`${infrastructureFailure}${error.message}`) : error;

export async function runScript(sandbox: Sandbox, step: string, lines: string[]): Promise<void> {
  const result = await sandbox.runCommand("bash", ["-c", ["set -e", ...lines].join("\n")]);
  if (result.exitCode !== 0) throw new Error(`${step} failed: ${result.stderr}`);
}

export function agentAtEffort(agent: Agent): Pick<ExperimentConfig, "model" | "agentOptions"> {
  const effort = effortFromEnvironment();
  return {
    model:
      agent === "codex"
        ? modelsFromEnvironment(agent).map((model) => `${model}?reasoningEffort=${effort}`)
        : modelsFromEnvironment(agent),
    agentOptions: agent === "claude-code" ? { effort } : undefined,
  };
}

export function arm(
  agent: Agent,
  skills: string[],
  {
    projectChecks = projectChecksByScenario,
    runs = 3,
  }: { projectChecks?: Record<string, ProjectCheck>; runs?: number } = {},
): ExperimentConfig {
  const predeployed = predeployedIntegrations(deleteIntegrationsNamed);
  const config: ExperimentConfig = {
    agent,
    ...agentAtEffort(agent),
    sandbox: "docker",
    runs: Number(process.env.EVAL_RUNS) || runs,
    earlyExit: false,
    copyFiles: "changed",
    timeout: 900,
    agentEnv: process.env.AMP_API_KEY ? { AMP_API_KEY: process.env.AMP_API_KEY } : undefined,
    editPrompt: (prompt) => {
      predeployed.runStarted();
      return prompt
        .replaceAll("{{project}}", evalProject ?? "{{project}}")
        .replaceAll(runIdPlaceholder, randomBytes(4).toString("hex"));
    },
    setup: async (sandbox) => {
      await installAmp(sandbox);
      if (skills.length > 0)
        await sandbox.writeFiles(skillFiles(skills, projectSkillsDirByAgent[agent]));
      const runId = randomBytes(4).toString("hex");
      await runScript(sandbox, "naming integrations", [giveIntegrationsRunUniqueNames(runId)]);
      await predeploy(
        sandbox,
        { runId, project: evalProject, apiKey: process.env.AMP_API_KEY },
        predeployed.willDeploy,
      );
      await runScript(sandbox, "committing the workspace", [foldSetupIntoBaselineCommit]);
    },
    onRunComplete: async ({ fixture, runIndex, config, runData }) => {
      const runStart = new Date(Date.now() - runData.result.duration * 1000);
      const label = `${fixture.name} [${runIndex + 1}] (${String(config.model)})`;
      const logFinalMessage = () =>
        process.stderr.write(
          `${label} final message: ${excerpt(finalAssistantMessage(runData.transcript) || "(none)", 800)}\n`,
        );
      const failed = failedChecks(runData.outputContent?.eval);
      if (failed.length > 0) {
        process.stderr.write(`${label} EVAL.ts failed: ${failed.join("; ")}\n`);
        logFinalMessage();
      }
      try {
        if (runData.result.error === undefined)
          await projectChecks[fixture.name]?.(fixture, runData, runStart);
      } catch (error) {
        if (failed.length === 0) logFinalMessage();
        throw asInfrastructureFailure(error);
      } finally {
        try {
          const shared = [
            ...sharedIntegrationNames(dirname(fixture.path)),
            ...sharedIntegrationNames(handWrittenScenarios),
          ];
          await deleteIntegrationsCreatedSince(
            runStart,
            integrationsDeployedIn(runData.transcript).filter((name) => !shared.includes(name)),
          ).catch((error: unknown) => {
            throw asInfrastructureFailure(error);
          });
        } finally {
          await predeployed.runFinished().catch((error: unknown) => {
            throw asInfrastructureFailure(error);
          });
        }
      }
    },
  };
  recordSkillsOfArm(config, skills);
  return config;
}
