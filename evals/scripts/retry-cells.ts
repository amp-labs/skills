import { readFileSync } from "node:fs";
import { checkPlannedRuns, isInvalid } from "../lib/gate.ts";
import { readPlan } from "../lib/plan.ts";

const [planFile, branchResults, mainResults] = process.argv.slice(2);
if (!planFile || !branchResults || !mainResults) {
  process.stderr.write("Usage: retry-cells.ts <plan.json> <branch results> <main results>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const invalid = checkPlannedRuns(plan, { branch: branchResults, main: mainResults }).filter(
  isInvalid,
);
const scenariosByModel = new Map<
  string,
  { side: string; arm: string; model: string; scenarios: Set<string> }
>();
for (const { side, arm, model, scenario } of invalid) {
  const key = JSON.stringify([side, arm, model]);
  const entry = scenariosByModel.get(key) ?? { side, arm, model, scenarios: new Set<string>() };
  entry.scenarios.add(scenario);
  scenariosByModel.set(key, entry);
}
const retries = [...scenariosByModel.values()].map(({ scenarios, ...entry }, index) => ({
  ...entry,
  models: entry.model.split("?")[0] ?? entry.model,
  scenarios: [...scenarios].join(" "),
  artifact: `retry-${entry.side}-${index + 1}`,
}));
process.stdout.write(`${JSON.stringify(retries)}\n`);
