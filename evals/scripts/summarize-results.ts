import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { directories, latestResults } from "../lib/results.ts";

type Row = { arm: string; modelDir: string; scenario: string; result: string };

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const latestRows = (resultsDir: string, arm: string): Row[] =>
  latestResults(resultsDir, arm).map(({ modelDir, scenario, passedRuns, totalRuns }) => ({
    arm,
    modelDir,
    scenario,
    result: `${passedRuns}/${totalRuns}`,
  }));

const allScenarios = directories(join(evalsDir, "evals"));

const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string",
  );

async function expectedRuns(arm: string): Promise<{ models: string[]; scenarios: string[] }> {
  const path = join(evalsDir, "experiments", `${arm}.ts`);
  if (!existsSync(path)) return { models: [], scenarios: [] };
  const experiment: unknown = await import(pathToFileURL(path).href);
  const config = isRecord(experiment) && isRecord(experiment.default) ? experiment.default : {};
  const scenarios = config.evals === undefined ? allScenarios : strings(config.evals);
  return { models: strings(config.model), scenarios };
}

async function armRows(resultsDir: string, arm: string): Promise<Row[]> {
  const rows = latestRows(resultsDir, arm);
  if (rows.length === 0) return [{ arm, modelDir: "", scenario: "", result: "no results" }];
  const { models, scenarios } = await expectedRuns(arm);
  const missing = models.flatMap((modelDir) =>
    scenarios
      .filter(
        (scenario) => !rows.some((row) => row.modelDir === modelDir && row.scenario === scenario),
      )
      .map((scenario) => ({ arm, modelDir, scenario, result: "missing" })),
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
  "| Scenario | Arm | Model | Passed |",
  "| --- | --- | --- | --- |",
  ...rows.map(
    (row) => `| ${row.scenario} | ${row.arm} | ${row.modelDir.split("?")[0]} | ${row.result} |`,
  ),
];
process.stdout.write(`${table.join("\n")}\n`);
if (incomplete) process.exitCode = 1;
