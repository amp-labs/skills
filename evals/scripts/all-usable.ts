import { readFileSync } from "node:fs";
import { checkPlannedRuns, isInvalid } from "../lib/gate.ts";
import { isSide, readPlan } from "../lib/plan.ts";

const [planFile, side, arm, resultsDir] = process.argv.slice(2);
if (!planFile || !isSide(side) || !arm || !resultsDir) {
  process.stderr.write("Usage: all-usable.ts <plan.json> <branch|main> <arm> <results>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8"))).filter(
  (cell) => cell.side === side && cell.arm === arm,
);
const runs = checkPlannedRuns(plan, { branch: resultsDir, main: resultsDir });
const unusable = runs.filter(isInvalid);
process.stdout.write(
  `${runs.length - unusable.length} of ${runs.length} planned runs of ${side} ${arm} are usable\n`,
);
if (runs.length === 0 || unusable.length > 0) process.exitCode = 1;
