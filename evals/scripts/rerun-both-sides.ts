import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { confirmation } from "../lib/collapse.ts";
import { checkPlannedRuns, isInvalid } from "../lib/gate.ts";
import { readPlan, type Side } from "../lib/plan.ts";
import { directories, mergeRepetitionsIntoTheEarliestRun } from "../lib/results.ts";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const [planFile, mainSkills, outDir] = process.argv.slice(2);
if (!planFile || !mainSkills || !outDir) {
  process.stderr.write("Usage: rerun-both-sides.ts <plan.json> <main skills dir> <results out>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const [firstCell] = plan;
if (!firstCell) process.exit(0);
const { arm, model } = firstCell;
if (plan.some((cell) => cell.arm !== arm || cell.model !== model)) {
  process.stderr.write("The plan must name one arm and one model\n");
  process.exit(1);
}

const skillsRoots: Record<Side, string> = {
  branch: fileURLToPath(new URL("../../skills/", import.meta.url)),
  main: resolve(mainSkills),
};
const suiteDir = join(evalsDir, "journeys");
const parked = mkdtempSync(join(tmpdir(), "parked-scenarios-"));

function invoke(side: Side, scenarios: string[], runs: number, into: string): void {
  const scenariosDir = join(suiteDir, "evals");
  const others = directories(scenariosDir).filter((name) => !scenarios.includes(name));
  mkdirSync(join(parked, side), { recursive: true });
  for (const name of others) renameSync(join(scenariosDir, name), join(parked, side, name));
  process.stdout.write(
    `Running ${side} ${arm} on ${model}, ${runs} runs: ${scenarios.join(" ")}\n`,
  );
  try {
    spawnSync("npm", ["run", "eval", "--", arm], {
      cwd: evalsDir,
      stdio: "inherit",
      env: {
        ...process.env,
        EVAL_MODEL: model,
        EVAL_RUNS: String(runs),
        EVAL_SKILLS_ROOT: skillsRoots[side],
      },
    });
  } finally {
    for (const name of others) renameSync(join(parked, side, name), join(scenariosDir, name));
  }
  const armResults = join(suiteDir, "results", arm);
  for (const run of directories(armResults)) renameSync(join(armResults, run), join(into, run));
  mergeRepetitionsIntoTheEarliestRun(into);
}

function runSide(side: Side, scenarios: string[], runs: number, into: string): void {
  const batch = mkdtempSync(join(tmpdir(), `${side}-runs-`));
  invoke(side, scenarios, runs, batch);
  const modelDir = join(into, side, arm, model);
  mkdirSync(modelDir, { recursive: true });
  for (const run of directories(batch)) renameSync(join(batch, run), join(modelDir, run));
  mergeRepetitionsIntoTheEarliestRun(modelDir);
}

const pack = (dir: string): void => {
  spawnSync(process.execPath, [join(evalsDir, "scripts", "pack-results.ts"), dir], {
    stdio: "inherit",
  });
};

const scenarios = [...new Set(plan.map((cell) => cell.scenario))];
for (let round = 0; round < confirmation.rounds; round++) {
  const order: Side[] = round % 2 === 0 ? ["branch", "main"] : ["main", "branch"];
  for (const side of order) runSide(side, scenarios, confirmation.runsPerRound, outDir);
}
pack(outDir);

const resultsOf = (dir: string): Record<Side, string> => ({
  branch: join(dir, "branch"),
  main: join(dir, "main"),
});
const invalid = checkPlannedRuns(plan, resultsOf(outDir)).filter(isInvalid);
if (invalid.length > 0)
  writeFileSync(
    join(outDir, "retried.json"),
    `${JSON.stringify(invalid.map(({ side, scenario, run }) => ({ side, scenario, run })))}\n`,
  );
const retried = mkdtempSync(join(tmpdir(), "confirmation-retries-"));
for (const side of ["branch", "main"] satisfies Side[]) {
  const sideRuns = invalid.filter((run) => run.side === side);
  if (sideRuns.length === 0) continue;
  const unusableByScenario = new Map<string, number>();
  for (const run of sideRuns)
    unusableByScenario.set(run.scenario, (unusableByScenario.get(run.scenario) ?? 0) + 1);
  for (const runs of new Set(unusableByScenario.values()))
    runSide(
      side,
      [...unusableByScenario].flatMap(([scenario, count]) => (count === runs ? [scenario] : [])),
      runs,
      retried,
    );
  pack(retried);
  spawnSync(
    process.execPath,
    [
      join(evalsDir, "scripts", "merge-retries.ts"),
      planFile,
      side,
      join(outDir, side),
      join(retried, side),
    ],
    { stdio: "inherit" },
  );
}
