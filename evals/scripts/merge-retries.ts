import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { checkPlannedRuns, isControl, isInvalid } from "../lib/gate.ts";
import { isSide, readPlan } from "../lib/plan.ts";
import { directories, everyRun, latestScenarioDirs, readSummary } from "../lib/results.ts";
import { packedOutcome, runOutcome } from "../lib/run-outcome.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const readIfExists = (path: string): string | undefined =>
  existsSync(path) ? readFileSync(path, "utf-8") : undefined;

const readJson = (path: string): unknown => JSON.parse(readIfExists(path) ?? "null");

function passed(runDir: string): boolean {
  const result = readJson(join(runDir, "result.json"));
  const { outcome } =
    packedOutcome(result) ?? runOutcome(result, readIfExists(join(runDir, "outputs", "eval.txt")));
  return outcome === "passed";
}

function recount(scenarioDir: string, retriedSummary: string, reportOnly: boolean): void {
  const runs = directories(scenarioDir).filter((name) => /^run-\d+$/.test(name));
  const passedRuns = runs.filter((run) => passed(join(scenarioDir, run))).length;
  const summary =
    readSummary(join(scenarioDir, "summary.json"), reportOnly) ??
    readSummary(retriedSummary, reportOnly);
  const totalRuns = runs.length;
  if (reportOnly && isRecord(summary) && summary.totalRuns !== totalRuns)
    delete summary.meanDuration;
  const counts = {
    totalRuns,
    passedRuns,
    passRate: `${totalRuns > 0 ? Math.round((passedRuns / totalRuns) * 100) : 0}%`,
  };
  writeFileSync(
    join(scenarioDir, "summary.json"),
    `${JSON.stringify({ ...(isRecord(summary) ? summary : {}), ...counts }, null, 2)}\n`,
  );
}

const [planFile, side, resultsDir, retriedDir] = process.argv.slice(2);
if (!planFile || !isSide(side) || !resultsDir || !retriedDir) {
  process.stderr.write("Usage: merge-retries.ts <plan.json> <branch|main> <results> <retried>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8"))).filter(
  (cell) => cell.side === side,
);
const unusable = checkPlannedRuns(plan, { branch: resultsDir, main: resultsDir }).filter(isInvalid);

for (const cell of plan) {
  const sameCell = (run: { arm: string; model?: string; modelDir?: string; scenario: string }) =>
    run.arm === cell.arm &&
    (run.model ?? run.modelDir) === cell.model &&
    run.scenario === cell.scenario;
  const retried = everyRun(retriedDir, cell.arm).filter(sameCell);
  const [firstRetried] = retried;
  if (!firstRetried) continue;
  const slots = unusable.filter(sameCell).map((run) => run.run);
  const scenarioDir =
    latestScenarioDirs(resultsDir, cell.arm).find(sameCell)?.dir ??
    join(
      resultsDir,
      cell.arm,
      cell.model,
      directories(join(resultsDir, cell.arm, cell.model)).at(-1) ??
        basename(dirname(dirname(firstRetried.dir))),
      cell.scenario,
    );
  mkdirSync(scenarioDir, { recursive: true });
  slots.forEach((slot, index) => {
    const replacement = retried[index];
    if (!replacement) return;
    rmSync(join(scenarioDir, slot), { recursive: true, force: true });
    renameSync(replacement.dir, join(scenarioDir, slot));
  });
  recount(scenarioDir, join(dirname(firstRetried.dir), "summary.json"), isControl(cell.arm));
}
