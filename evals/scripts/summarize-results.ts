import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  average,
  count,
  directories,
  latestResults,
  type Mean,
  onlyModelRun,
  seconds,
} from "../lib/results.ts";
import { countsTowardGate, isControl } from "../lib/gate.ts";
import { scheduledModels } from "../lib/tier-plan.ts";

type Row = {
  arm: string;
  modelDir: string;
  scenario: string;
  result: string;
  duration: Mean | null;
  tokens: Mean | null;
  toolCalls: Mean | null;
};

const unmeasured = { duration: null, tokens: null, toolCalls: null };

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const scenarios = directories(
  process.env.EVAL_SCENARIOS_DIR ?? join(evalsDir, "journeys", "evals"),
);
const experimentsDir =
  process.env.EVAL_EXPERIMENTS_DIR ?? join(evalsDir, "journeys", "experiments");
const plannedModels = process.env.EVAL_MODELS?.split(/\s+/).filter((model) => model !== "");
const repetitions = process.env.EVAL_REPETITIONS ? Number(process.env.EVAL_REPETITIONS) : undefined;

const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string",
  );

async function experimentOf(arm: string): Promise<{ models: string[]; runs: number }> {
  const path = join(experimentsDir, `${arm}.ts`);
  if (!existsSync(path)) return { models: [], runs: 0 };
  const experiment: unknown = await import(pathToFileURL(path).href);
  const config = isRecord(experiment) && isRecord(experiment.default) ? experiment.default : {};
  return {
    models: strings(config.model).filter(
      (model) => plannedModels === undefined || plannedModels.includes(model.split("?")[0] ?? ""),
    ),
    runs: typeof config.runs === "number" ? config.runs : 0,
  };
}

async function armRows(resultsDir: string, arm: string): Promise<Row[]> {
  if (plannedModels !== undefined && scheduledModels(arm, plannedModels).length === 0) return [];
  const experiment = await experimentOf(arm);
  const plannedRuns = repetitions === undefined ? 0 : experiment.runs * repetitions;
  const unreadable: Row[] = [];
  const rows = latestResults(
    resultsDir,
    arm,
    gate && isControl(arm)
      ? (where) => unreadable.push({ ...where, result: "unreadable summary", ...unmeasured })
      : undefined,
  ).map(({ passedRuns, totalRuns, ...result }) => ({
    ...result,
    result:
      totalRuns < plannedRuns
        ? `${passedRuns}/${totalRuns}, missing ${plannedRuns - totalRuns}`
        : `${passedRuns}/${totalRuns}`,
  }));
  rows.push(...unreadable);
  if (rows.length === 0)
    return [{ arm, modelDir: "", scenario: "", result: "no results", ...unmeasured }];
  const narrowedTo = onlyModelRun(resultsDir, arm);
  const models = narrowedTo === undefined ? experiment.models : [narrowedTo];
  const missing = models.flatMap((modelDir) =>
    scenarios
      .filter(
        (scenario) => !rows.some((row) => row.modelDir === modelDir && row.scenario === scenario),
      )
      .map((scenario) => ({ arm, modelDir, scenario, result: "missing", ...unmeasured })),
  );
  return [...rows, ...missing];
}

const gate = process.argv[2] === "--gate";
const [resultsDir = "results", ...arms] = process.argv.slice(gate ? 3 : 2);
if (arms.length === 0) {
  process.stderr.write("Name at least one arm to summarize.\n");
  process.exit(1);
}
const rows = (await Promise.all(arms.map((arm) => armRows(resultsDir, arm)))).flat();
const incomplete = rows.some(
  (row) => (!gate || countsTowardGate(row)) && /^no results$|missing/.test(row.result),
);

const table = [
  ...(gate && arms.some(isControl) ? ["No-skill controls are reported only.", ""] : []),
  "| Scenario | Arm | Model | Passed | Mean time | Mean tokens | Mean tool calls |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (row) =>
      `| ${row.scenario} | ${row.arm} | ${row.modelDir.split("?")[0]} | ${row.result} | ${seconds(row.duration)} | ${count(row.tokens)} | ${average(row.toolCalls)} |`,
  ),
];
process.stdout.write(`${table.join("\n")}\n`);
if (incomplete) process.exitCode = 1;
