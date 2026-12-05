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

const latestRows = (resultsDir: string, arm: string): Row[] =>
  latestResults(resultsDir, arm).map(({ passedRuns, totalRuns, ...result }) => ({
    ...result,
    result: `${passedRuns}/${totalRuns}`,
  }));

const scenarios = directories(process.env.EVAL_SCENARIOS_DIR ?? join(evalsDir, "evals"));

const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string",
  );

async function expectedModels(arm: string): Promise<string[]> {
  const path = join(evalsDir, "experiments", `${arm}.ts`);
  if (!existsSync(path)) return [];
  const experiment: unknown = await import(pathToFileURL(path).href);
  const config = isRecord(experiment) && isRecord(experiment.default) ? experiment.default : {};
  return strings(config.model);
}

async function armRows(resultsDir: string, arm: string): Promise<Row[]> {
  const rows = latestRows(resultsDir, arm);
  if (rows.length === 0)
    return [{ arm, modelDir: "", scenario: "", result: "no results", ...unmeasured }];
  const narrowedTo = onlyModelRun(resultsDir, arm);
  const models = narrowedTo === undefined ? await expectedModels(arm) : [narrowedTo];
  const missing = models.flatMap((modelDir) =>
    scenarios
      .filter(
        (scenario) => !rows.some((row) => row.modelDir === modelDir && row.scenario === scenario),
      )
      .map((scenario) => ({ arm, modelDir, scenario, result: "missing", ...unmeasured })),
  );
  return [...rows, ...missing];
}

const [resultsDir = "results", ...arms] = process.argv.slice(2);
if (arms.length === 0) {
  process.stderr.write("Name at least one arm to summarize.\n");
  process.exit(1);
}
const rows = (await Promise.all(arms.map((arm) => armRows(resultsDir, arm)))).flat();
const incomplete = rows.some((row) => row.result === "no results" || row.result === "missing");

const table = [
  "| Scenario | Arm | Model | Passed | Mean time | Mean tokens | Mean tool calls |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (row) =>
      `| ${row.scenario} | ${row.arm} | ${row.modelDir.split("?")[0]} | ${row.result} | ${seconds(row.duration)} | ${count(row.tokens)} | ${average(row.toolCalls)} |`,
  ),
];
process.stdout.write(`${table.join("\n")}\n`);
if (incomplete) process.exitCode = 1;
