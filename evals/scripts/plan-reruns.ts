import { readFileSync } from "node:fs";
import { brokeAHardRule, collapseFlags } from "../lib/collapse.ts";
import { checkPlannedRuns } from "../lib/gate.ts";
import { type PlannedCell, readPlan } from "../lib/plan.ts";
import { firstLook, rerunPlan } from "../lib/worse.ts";

const [planFile, branchResults, mainResults] = process.argv.slice(2);
if (!planFile || !branchResults || !mainResults) {
  process.stderr.write("Usage: plan-reruns.ts <plan.json> <branch results> <main results>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const runs = checkPlannedRuns(plan, { branch: branchResults, main: mainResults });

const jobs = new Map<string, PlannedCell[]>();
const cells = brokeAHardRule(runs) ? [] : rerunPlan(collapseFlags(runs), firstLook(runs));
for (const cell of cells) {
  const key = [cell.arm, cell.model].join("\n");
  jobs.set(key, [...(jobs.get(key) ?? []), cell]);
}

const matrix = [...jobs.values()].flatMap((jobCells, index) => {
  const [first] = jobCells;
  if (!first) return [];
  const scenarios = [...new Set(jobCells.map((cell) => cell.scenario))];
  return [
    {
      arm: first.arm,
      model: first.model,
      scenarios: scenarios.join(" "),
      plan: jobCells,
      artifact: `rerun-${index + 1}`,
    },
  ];
});
process.stdout.write(`${JSON.stringify(matrix)}\n`);
