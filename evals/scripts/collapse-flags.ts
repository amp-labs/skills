import { readFileSync } from "node:fs";
import { brokeAHardRule, collapseFlags, confirmationPlan } from "../lib/collapse.ts";
import { checkPlannedRuns, countsTowardGate } from "../lib/gate.ts";
import { type PlannedCell, readPlan } from "../lib/plan.ts";

const [planFile, branchResults, mainResults] = process.argv.slice(2);
if (!planFile || !branchResults || !mainResults) {
  process.stderr.write("Usage: collapse-flags.ts <plan.json> <branch results> <main results>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const runs = checkPlannedRuns(plan, { branch: branchResults, main: mainResults }).filter(
  countsTowardGate,
);

const jobs = new Map<string, PlannedCell[]>();
const flags = brokeAHardRule(runs) ? [] : collapseFlags(runs);
for (const cell of confirmationPlan(flags)) {
  const key = [cell.arm, cell.model].join("\n");
  jobs.set(key, [...(jobs.get(key) ?? []), cell]);
}

const matrix = [...jobs.values()].flatMap((cells, index) => {
  const [first] = cells;
  if (!first) return [];
  const scenarios = [...new Set(cells.map((cell) => cell.scenario))];
  return [
    {
      arm: first.arm,
      model: first.model,
      scenarios: scenarios.join(" "),
      plan: cells,
      artifact: `confirm-${index + 1}`,
    },
  ];
});
process.stdout.write(`${JSON.stringify(matrix)}\n`);
