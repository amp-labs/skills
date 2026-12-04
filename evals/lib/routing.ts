import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  type EvalRunData,
  type ExperimentConfig,
  parseTranscript,
  type Sandbox,
  type TranscriptEvent,
} from "@vercel/agent-eval";
import { parse } from "yaml";
import { installAmp } from "./amp.ts";
import { agentAtEffort, foldSetupIntoBaselineCommit, runScript } from "./arm.ts";
import { type Agent, projectSkillsDirByAgent } from "./models.ts";
import type { Budget } from "./routing-watchdog.ts";
import { allSkills, designSkills, skillFiles } from "./skills.ts";

export const jobs = [
  "set-up-integration",
  "install-ui",
  "receive-webhooks",
  "change-integration",
  "troubleshoot",
  "cli-only",
  "not-ampersand",
] as const;

export type Job = (typeof jobs)[number];

const isJob = (value: unknown): value is Job => jobs.some((job) => job === value);

export type RoutingPrompt = { id: string; job: Job; prompt: string };

export const routingDir = fileURLToPath(new URL("../routing/", import.meta.url));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function parseRoutingPrompts(yaml: string): RoutingPrompt[] {
  const entries: unknown = parse(yaml);
  if (!Array.isArray(entries)) throw new Error("the routing prompts must be a list");
  const prompts = entries.map((entry: unknown, index): RoutingPrompt => {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      !/^[a-z0-9-]+$/.test(entry.id) ||
      !isJob(entry.job) ||
      typeof entry.prompt !== "string" ||
      entry.prompt.trim() === ""
    )
      throw new Error(
        `routing prompt ${index + 1} needs an id of lowercase letters, digits and dashes, a job from ${jobs.join(", ")}, and a prompt`,
      );
    return { id: entry.id, job: entry.job, prompt: entry.prompt.trim() };
  });
  const repeated = prompts.filter(
    (prompt, index) => prompts.findIndex(({ id }) => id === prompt.id) !== index,
  );
  if (repeated.length > 0)
    throw new Error(`routing prompt ids repeat: ${repeated.map(({ id }) => id).join(", ")}`);
  return prompts;
}

export const routingPrompts = (): RoutingPrompt[] =>
  parseRoutingPrompts(
    readFileSync(process.env.ROUTING_PROMPTS ?? `${routingDir}prompts.yaml`, "utf-8"),
  );

export type Design = {
  skills: () => string[];
  root?: string;
  skillsForJob: Record<Job, string[]>;
  mayAlsoLoad?: string[];
};

const oneSkillForEveryJob = (skill: string): Record<Job, string[]> => ({
  "set-up-integration": [skill],
  "install-ui": [skill],
  "receive-webhooks": [skill],
  "change-integration": [skill],
  troubleshoot: [skill],
  "cli-only": [skill],
  "not-ampersand": [],
});

const fromDesign = (name: string) => {
  const { names, root } = designSkills(name);
  return { skills: () => names, root };
};

export const designs = {
  current: {
    skills: allSkills,
    skillsForJob: {
      "set-up-integration": ["amp-new-integration"],
      "install-ui": ["amp-new-integration"],
      "receive-webhooks": ["amp-new-integration"],
      "change-integration": ["amp-cli"],
      troubleshoot: ["amp-cli"],
      "cli-only": ["amp-cli"],
      "not-ampersand": [],
    },
    mayAlsoLoad: ["amp-cli"],
  },
  "one-skill": { ...fromDesign("one-skill"), skillsForJob: oneSkillForEveryJob("ampersand") },
  "task-skills": {
    ...fromDesign("task-skills"),
    skillsForJob: {
      "set-up-integration": ["amp-set-up-integration"],
      "install-ui": ["amp-install-ui"],
      "receive-webhooks": ["amp-receive-webhooks"],
      "change-integration": ["amp-change-integration"],
      troubleshoot: ["amp-change-integration"],
      "cli-only": ["amp-cli"],
      "not-ampersand": [],
    },
    mayAlsoLoad: ["amp-cli"],
  },
  minimal: { ...fromDesign("minimal"), skillsForJob: oneSkillForEveryJob("ampersand") },
} satisfies Record<string, Design>;

export type DesignName = keyof typeof designs;

const isDesignName = (name: string): name is DesignName => name in designs;

const agentsByArmPrefix: Record<string, Agent> = { claude: "claude-code", codex: "codex" };

export function routingArmParts(arm: string): { agent: Agent; design: DesignName } {
  const [prefix = "", ...rest] = arm.split("-");
  const agent = agentsByArmPrefix[prefix];
  const design = rest.join("-");
  if (agent === undefined || !isDesignName(design))
    throw new Error(
      `routing arm "${arm}" must be named <claude|codex>-<design>, with a design from ${Object.keys(designs).join(", ")}`,
    );
  return { agent, design };
}

const skillFilePath = /skills\/([\w.-]+)\/SKILL\.md/g;

function skillsLoadedBy(event: TranscriptEvent): string[] {
  if (event.type !== "tool_call" || event.tool === undefined) return [];
  const args = event.tool.args ?? {};
  const skillTool =
    event.tool.originalName === "Skill" && typeof args.skill === "string"
      ? [args.skill.replace(/^\//, "")]
      : [];
  const readsSkillFile = [...JSON.stringify(args).matchAll(skillFilePath)].flatMap(
    (match) => match[1] ?? [],
  );
  return [...skillTool, ...readsSkillFile];
}

const sessionToolCall = /^(function_call|custom_tool_call|local_shell_call)$/;

function jsonOrUndefined(line: string): unknown {
  try {
    const value: unknown = JSON.parse(line);
    return value;
  } catch {
    return undefined;
  }
}

function skillsReadInCodexSessionLog(transcript: string): string[] {
  return transcript.split("\n").flatMap((line) => {
    if (!line.includes('"response_item"')) return [];
    const entry = jsonOrUndefined(line);
    if (
      !isRecord(entry) ||
      !isRecord(entry.payload) ||
      typeof entry.payload.type !== "string" ||
      !sessionToolCall.test(entry.payload.type)
    )
      return [];
    return [...JSON.stringify(entry.payload).matchAll(skillFilePath)].flatMap(
      (match) => match[1] ?? [],
    );
  });
}

export function skillsLoaded(transcript: string, agent: Agent): string[] {
  const { events } = parseTranscript(transcript, agent);
  const fromSessionLog = agent === "codex" ? skillsReadInCodexSessionLog(transcript) : [];
  return [...new Set([...events.flatMap(skillsLoadedBy), ...fromSessionLog])];
}

export type RoutingOutcome = { loaded: string[]; expected: string[]; correct: boolean };

export function routingOutcome(
  transcript: string,
  agent: Agent,
  design: Design,
  job: Job,
): RoutingOutcome {
  const installed = design.skills();
  const loaded = skillsLoaded(transcript, agent)
    .filter((skill) => installed.includes(skill))
    .sort();
  const expected = [...design.skillsForJob[job]].sort();
  const allowed = expected.length === 0 ? [] : [...expected, ...(design.mayAlsoLoad ?? [])];
  const correct =
    expected.every((skill) => loaded.includes(skill)) &&
    loaded.every((skill) => allowed.includes(skill));
  return { loaded, expected, correct };
}

export const skillsLabel = (skills: string[]): string =>
  skills.length > 0 ? skills.join(" + ") : "none";

export const routingBudget: Budget = { toolCalls: 4, seconds: 120 };
const concurrentRuns = 10;
const watchdogPath = "$HOME/.routing-watchdog.mts";
const watchdogSource = fileURLToPath(new URL("routing-watchdog.ts", import.meta.url));

async function startWatchdog(sandbox: Sandbox, budget: Budget): Promise<void> {
  const source = readFileSync(watchdogSource).toString("base64");
  await runScript(sandbox, "starting the routing watchdog", [
    `printf %s '${source}' | base64 -d > "${watchdogPath}"`,
    `nohup node "${watchdogPath}" ${budget.toolCalls} ${budget.seconds} > /dev/null 2>&1 &`,
  ]);
}

function slots(size: number) {
  let free = size;
  const waiting: (() => void)[] = [];
  return {
    take: (): Promise<void> => {
      if (free > 0) {
        free -= 1;
        return Promise.resolve();
      }
      return new Promise((resolve) => waiting.push(resolve));
    },
    give: (): void => {
      const next = waiting.shift();
      if (next) next();
      else free = Math.min(size, free + 1);
    },
  };
}

function scored(run: EvalRunData, outcome: RoutingOutcome | undefined): EvalRunData {
  if (outcome === undefined)
    return {
      ...run,
      result: {
        ...run.result,
        status: "failed",
        error: `no transcript: ${run.result.error ?? "the run ended before the agent started"}`,
      },
    };
  return {
    ...run,
    result: {
      ...run.result,
      status: outcome.correct ? "passed" : "failed",
      error: outcome.correct
        ? undefined
        : `loaded ${skillsLabel(outcome.loaded)}, expected ${skillsLabel(outcome.expected)}`,
    },
  };
}

export function routingArm(agent: Agent, designName: DesignName): ExperimentConfig {
  const design: Design = designs[designName];
  const skills = design.skills();
  const jobOf = new Map(routingPrompts().map(({ id, job }) => [id, job]));
  const runSlots = slots(concurrentRuns);
  return {
    agent,
    ...agentAtEffort(agent),
    sandbox: "docker",
    runs: 1,
    earlyExit: false,
    copyFiles: "none",
    validation: "none",
    timeout: 4 * 60 * 60,
    setup: async (sandbox) => {
      await runSlots.take();
      await installAmp(sandbox);
      if (skills.length > 0)
        await sandbox.writeFiles(skillFiles(skills, projectSkillsDirByAgent[agent], design.root));
      await runScript(sandbox, "committing the workspace", [foldSetupIntoBaselineCommit]);
      await startWatchdog(sandbox, routingBudget);
    },
    onRunComplete: ({ fixture, runData }) => {
      runSlots.give();
      const job = jobOf.get(fixture.name);
      if (job === undefined) throw new Error(`${fixture.name} is not in routing/prompts.yaml`);
      return scored(
        runData,
        runData.transcript ? routingOutcome(runData.transcript, agent, design, job) : undefined,
      );
    },
  };
}
