import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import type { Agent } from "../lib/models.ts";
import {
  designs,
  jobs,
  parseRoutingPrompts,
  routingArmParts,
  routingOutcome,
  routingPrompts,
  skillsLabel,
  skillsLoaded,
} from "../lib/routing.ts";
import { isAgentCommand, isSpent, toolCallsIn } from "../lib/routing-watchdog.ts";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const transcriptsDir = fileURLToPath(new URL("fixtures/routing/transcripts/", import.meta.url));

const transcripts = readdirSync(transcriptsDir).map((file) => file.replace(/\.jsonl$/, ""));
const agentOf = (name: string): Agent => (name.startsWith("codex") ? "codex" : "claude-code");

test.each(transcripts)("%s", async (name) => {
  const transcript = readFileSync(join(transcriptsDir, `${name}.jsonl`), "utf-8");
  const agent = agentOf(name);
  const recording = [
    `skills loaded: ${skillsLabel(skillsLoaded(transcript, agent))}`,
    `tool calls the watchdog counts: ${toolCallsIn(transcript)}`,
    "",
    "current design, by expected job:",
    ...jobs.map((job) => {
      const { loaded, correct } = routingOutcome(transcript, agent, designs.current, job);
      return `  ${job}: ${skillsLabel(loaded)} ${correct ? "correct" : "wrong"}`;
    }),
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/routing/${name}.txt`);
});

test("the prompt set labels about 150 prompts, at least 15 for each job", () => {
  const prompts = routingPrompts();
  expect(prompts.length).toBeGreaterThanOrEqual(150);
  for (const job of jobs)
    expect(prompts.filter((prompt) => prompt.job === job).length, job).toBeGreaterThanOrEqual(15);
});

test("rejects a prompt without a known job, and repeated ids", () => {
  expect(() => parseRoutingPrompts("- id: a-1\n  job: deploy\n  prompt: Deploy it.\n")).toThrow(
    /a job from/,
  );
  expect(() =>
    parseRoutingPrompts(
      "- id: a-1\n  job: cli-only\n  prompt: Deploy it.\n- id: a-1\n  job: cli-only\n  prompt: Again.\n",
    ),
  ).toThrow(/repeat: a-1/);
});

test("every design maps each job only to skills it installs", () => {
  for (const design of Object.values(designs))
    for (const job of jobs)
      expect(design.skills()).toEqual(expect.arrayContaining(design.skillsForJob[job]));
});

test("reads the agent and design from a routing arm's name", () => {
  expect(routingArmParts("codex-current")).toEqual({ agent: "codex", design: "current" });
  expect(() => routingArmParts("claude-all-skills")).toThrow(/<claude\|codex>-<design>/);
});

test("the watchdog stops only the agent's own process", () => {
  expect(
    isAgentCommand([
      "claude",
      "--print",
      "--model",
      "claude-opus-5-5",
      "--dangerously-skip-permissions",
      "Deploy it.",
    ]),
  ).toBe(true);
  expect(
    isAgentCommand([
      "node",
      "/usr/local/lib/node_modules/@openai/codex/bin/codex.js",
      "exec",
      "--profile",
      "default",
      "--dangerously-bypass-approvals-and-sandbox",
      "--json",
      "Deploy it.",
    ]),
  ).toBe(true);
  expect(isAgentCommand(["node", "__agent_eval__/run.mjs", '{"prompt":"--print exec"}'])).toBe(
    false,
  );
  expect(isAgentCommand(["codex", "login", "--with-api-key"])).toBe(false);
  expect(isAgentCommand(["node", "/home/node/.routing-watchdog.mts", "4", "120"])).toBe(false);
});

test("the watchdog's budget ends at the tool-call limit or the time limit", () => {
  const budget = { toolCalls: 4, seconds: 120 };
  expect(isSpent(budget, 3, 119)).toBe(false);
  expect(isSpent(budget, 4, 10)).toBe(true);
  expect(isSpent(budget, 0, 120)).toBe(true);
});

const reportCases: Record<string, string[]> = {
  "latest-run-per-model": ["test/fixtures/routing/results", "claude-current"],
  "one-model-run": ["test/fixtures/routing/results", "codex-current"],
  "planned-model-without-results": ["test/fixtures/routing/results", "claude-current"],
  "prompt-that-never-ran": ["test/fixtures/routing/results", "codex-current"],
  "prompts-without-a-transcript": [
    "test/fixtures/routing/results-without-transcripts",
    "codex-current",
  ],
  "leaves-out-arms-without-scheduled-models": [
    "test/fixtures/routing/results",
    "claude-current",
    "codex-current",
  ],
};

const reportEnvs: Record<string, Record<string, string>> = {
  "planned-model-without-results": { EVAL_MODELS: "claude-opus-5-5 claude-sonnet-5-5 gpt-6-luna" },
  "leaves-out-arms-without-scheduled-models": { EVAL_MODELS: "claude-opus-5-5" },
  "prompt-that-never-ran": { ROUTING_PROMPTS: "test/fixtures/routing/prompts-with-one-unrun.yaml" },
};

test.each(Object.keys(reportCases))("report: %s", async (name) => {
  const args = reportCases[name] ?? [];
  const run = spawnSync("node", ["scripts/routing-report.ts", ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
    env: {
      ...process.env,
      ROUTING_PROMPTS: "test/fixtures/routing/prompts.yaml",
      ...reportEnvs[name],
    },
  });
  const recording = [
    `$ node scripts/routing-report.ts ${args.join(" ")}`,
    `exit code: ${run.status}`,
    "stdout:",
    run.stdout,
    "stderr:",
    run.stderr,
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/routing-report/${name}.txt`);
});
