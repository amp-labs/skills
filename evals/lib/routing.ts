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
import { allSkills, skillFiles } from "./skills.ts";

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
  skillsForJob: Record<Job, string[]>;
  mayAlsoLoad?: string[];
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
const skillsIn = (text: string): string[] =>
  [...text.matchAll(skillFilePath)].flatMap((match) => match[1] ?? []);

const commandWrapper = /(^|\/)(env|timeout|sudo|nohup)$|^-\w+$|^\w+=|^\d+[smh]?$/;
const shellProgram = /(^|\/)(ba|z)?sh$/;
const printsFileContent = /(^|\/)(cat|head|tail|sed|awk|less|more|bat|nl)$/;

function substitutionEnd(script: string, start: number): number {
  if (script[start] === "`") {
    const end = script.indexOf("`", start + 1);
    return end === -1 ? script.length : end;
  }
  let depth = 0;
  for (let i = start + 1; i < script.length; i++) {
    if (script[i] === "(") depth++;
    else if (script[i] === ")" && --depth === 0) return i;
  }
  return script.length;
}

function simpleCommands(script: string): string[][] {
  const commands: string[][] = [];
  let words: string[] = [];
  let word: string | undefined;
  let quote = "";
  const endWord = () => {
    if (word !== undefined) words.push(word);
    word = undefined;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) commands.push(words);
    words = [];
  };
  for (let i = 0; i < script.length; i++) {
    const char = script[i] ?? "";
    if (quote) {
      if (char === quote) quote = "";
      else if (char === "\\" && quote === '"') word = (word ?? "") + (script[++i] ?? "");
      else if (quote === '"' && (char === "`" || script.startsWith("$(", i))) {
        const end = substitutionEnd(script, i);
        commands.push(...simpleCommands(script.slice(i + (char === "`" ? 1 : 2), end)));
        word = (word ?? "") + script.slice(i, end + 1);
        i = end;
      } else word = (word ?? "") + char;
    } else if (char === "\\") {
      word = (word ?? "") + (script[++i] ?? "");
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= "";
    } else if (char === "\n" || ";&|()`".includes(char)) {
      endCommand();
    } else if (/\s/.test(char)) {
      endWord();
    } else {
      word = (word ?? "") + char;
    }
  }
  endCommand();
  return commands;
}

export function skillsReadByShell(command: string): string[] {
  return simpleCommands(command).flatMap((words) => {
    const start = words.findIndex((word) => !commandWrapper.test(word));
    const program = words[start] ?? "";
    if (shellProgram.test(program)) {
      const script = words.slice(start + 1).find((_, i, rest) => /^-\w*c$/.test(rest[i - 1] ?? ""));
      return script === undefined ? [] : skillsReadByShell(script);
    }
    return printsFileContent.test(program) ? skillsIn(words.slice(start + 1).join(" ")) : [];
  });
}

const shellQuoted = (word: string): string =>
  /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`;

function skillsLoadedBy(event: TranscriptEvent): string[] {
  if (event.type !== "tool_call" || event.tool === undefined) return [];
  const args = event.tool.args ?? {};
  if (event.tool.originalName === "Skill" && typeof args.skill === "string")
    return [args.skill.replace(/^\//, "")];
  if (event.tool.name === "file_read") return skillsIn(JSON.stringify(args));
  return typeof args.command === "string" ? skillsReadByShell(args.command) : [];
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

function commandsIn(value: unknown): string[] {
  if (typeof value === "string") {
    const parsed = value.trimStart().startsWith("{") ? jsonOrUndefined(value) : undefined;
    return parsed === undefined ? [value] : commandsIn(parsed);
  }
  if (Array.isArray(value))
    return value.every((item) => typeof item === "string")
      ? [value.map(shellQuoted).join(" ")]
      : value.flatMap(commandsIn);
  return isRecord(value) ? Object.values(value).flatMap(commandsIn) : [];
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
    return commandsIn(entry.payload).flatMap(skillsReadByShell);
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
        await sandbox.writeFiles(skillFiles(skills, projectSkillsDirByAgent[agent]));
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
