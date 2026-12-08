import { readFileSync } from "node:fs";
import { type CheckedRun, checkPlannedRuns, isInvalid } from "../lib/gate.ts";
import { readPlan } from "../lib/plan.ts";

type Retry = { side: string; arm: string; model: string; runs: number; scenarios: string[] };

const [planFile, branchResults, mainResults] = process.argv.slice(2);
if (!planFile || !branchResults || !mainResults) {
  process.stderr.write("Usage: retry-cells.ts <plan.json> <branch results> <main results>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const invalid = checkPlannedRuns(plan, { branch: branchResults, main: mainResults }).filter(
  isInvalid,
);

const invalidByScenario = new Map<string, CheckedRun[]>();
for (const run of invalid) {
  const key = [run.side, run.arm, run.model, run.scenario].join("\n");
  invalidByScenario.set(key, [...(invalidByScenario.get(key) ?? []), run]);
}

const retries = new Map<string, Retry>();
for (const runs of invalidByScenario.values()) {
  const [first] = runs;
  if (!first) continue;
  const { side, arm, model, scenario } = first;
  const key = [side, arm, model, runs.length].join("\n");
  const retry = retries.get(key) ?? { side, arm, model, runs: runs.length, scenarios: [] };
  retry.scenarios.push(scenario);
  retries.set(key, retry);
}

const matrix = [...retries.values()].map(({ scenarios, ...retry }, index) => ({
  ...retry,
  models: retry.model.split("?")[0] ?? retry.model,
  scenarios: scenarios.join(" "),
  artifact: `retry-${retry.side}-${index + 1}`,
}));
process.stdout.write(`${JSON.stringify(matrix)}\n`);
