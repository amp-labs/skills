import { readFileSync } from "node:fs";
import { brokeAHardRule, collapseFlags } from "../lib/collapse.ts";
import { checkPlannedRuns } from "../lib/gate.ts";
import { type PlannedCell, readPlan, type Side } from "../lib/plan.ts";
import { rerunKey } from "../lib/reuse.ts";
import { firstLook, rerunPlan } from "../lib/worse.ts";

const [planFile, branchResults, mainResults, keysFile] = process.argv.slice(2);
if (!planFile || !branchResults || !mainResults) {
  process.stderr.write(
    "Usage: plan-reruns.ts <plan.json> <branch results> <main results> [first-run keys.json]\n",
  );
  process.exit(1);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const keys: unknown = keysFile ? JSON.parse(readFileSync(keysFile, "utf-8")) : [];
const stageOneKey = (side: Side, arm: string): string | undefined =>
  (Array.isArray(keys) ? keys : []).flatMap((entry: unknown) =>
    isRecord(entry) && entry.side === side && entry.arm === arm && typeof entry.key === "string"
      ? [entry.key]
      : [],
  )[0];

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
  const branch = stageOneKey("branch", first.arm);
  const main = stageOneKey("main", first.arm);
  return [
    {
      arm: first.arm,
      model: first.model,
      scenarios: scenarios.join(" "),
      plan: jobCells,
      artifact: `rerun-${index + 1}`,
      key: branch && main ? rerunKey({ branch, main }, jobCells) : "",
    },
  ];
});
process.stdout.write(`${JSON.stringify(matrix)}\n`);
