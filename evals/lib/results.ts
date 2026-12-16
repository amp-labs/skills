import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Mean = { runs: number; mean: number };

export type ScenarioResult = {
  arm: string;
  modelDir: string;
  scenario: string;
  passedRuns: number;
  totalRuns: number;
  duration: Mean | null;
  tokens: Mean | null;
  toolCalls: Mean | null;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const directories = (path: string): string[] =>
  existsSync(path)
    ? readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

const readJson = (path: string): unknown =>
  existsSync(path) ? JSON.parse(readFileSync(path, "utf-8")) : null;

export function combinedMean(parts: (Mean | null)[]): Mean | null {
  const reported = parts.filter((part): part is Mean => part !== null && part.runs > 0);
  const runs = reported.reduce((sum, part) => sum + part.runs, 0);
  if (runs === 0) return null;
  return { runs, mean: reported.reduce((sum, part) => sum + part.mean * part.runs, 0) / runs };
}

function tokensIn(usage: unknown): Mean | null {
  if (
    !isRecord(usage) ||
    typeof usage.runsWithUsage !== "number" ||
    typeof usage.meanTotalTokens !== "number"
  )
    return null;
  return { runs: usage.runsWithUsage, mean: usage.meanTotalTokens };
}

function toolCallsIn(scenarioDir: string): Mean | null {
  const counts = directories(scenarioDir)
    .filter((name) => /^run-\d+$/.test(name))
    .flatMap((run) => {
      const result = readJson(join(scenarioDir, run, "result.json"));
      return isRecord(result) &&
        isRecord(result.o11y) &&
        typeof result.o11y.totalToolCalls === "number"
        ? [result.o11y.totalToolCalls]
        : [];
    });
  return combinedMean(counts.map((count) => ({ runs: 1, mean: count })));
}

export function readSummary(path: string, reportOnly: boolean): unknown {
  try {
    return readJson(path);
  } catch (error) {
    if (!reportOnly) throw error;
    return null;
  }
}

function scenarioResult(
  scenarioDir: string,
  summary: unknown,
): Omit<ScenarioResult, "arm" | "modelDir" | "scenario"> | null {
  if (
    !isRecord(summary) ||
    typeof summary.passedRuns !== "number" ||
    typeof summary.totalRuns !== "number"
  )
    return null;
  return {
    passedRuns: summary.passedRuns,
    totalRuns: summary.totalRuns,
    duration:
      typeof summary.meanDuration === "number"
        ? { runs: summary.totalRuns, mean: summary.meanDuration }
        : null,
    tokens: tokensIn(summary.usage),
    toolCalls: toolCallsIn(scenarioDir),
  };
}

const holdsScenarioResults = (dir: string): boolean =>
  directories(dir).some((name) => existsSync(join(dir, name, "summary.json")));

function modelOfRun(runDir: string): string {
  for (const scenario of directories(runDir))
    for (const run of directories(join(runDir, scenario))) {
      const result = readJson(join(runDir, scenario, run, "result.json"));
      if (isRecord(result) && typeof result.model === "string") return result.model;
    }
  return "";
}

type ScenarioDir = { arm: string; modelDir: string; scenario: string; dir: string };

const scenarioDirsIn = (runDir: string, arm: string, modelDir: string): ScenarioDir[] =>
  directories(runDir).map((scenario) => ({ arm, modelDir, scenario, dir: join(runDir, scenario) }));

function armLayout(armDir: string): { modelDirs: string[]; singleModelRun: string | undefined } {
  const children = directories(armDir);
  return {
    modelDirs: children.filter((name) => !holdsScenarioResults(join(armDir, name))),
    singleModelRun: children.filter((name) => holdsScenarioResults(join(armDir, name))).at(-1),
  };
}

const runDirectories = (scenarioDir: string): string[] =>
  directories(scenarioDir)
    .filter((name) => /^run-\d+$/.test(name))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));

export function latestScenarioDirs(resultsDir: string, arm: string): ScenarioDir[] {
  const armDir = join(resultsDir, arm);
  const { modelDirs, singleModelRun } = armLayout(armDir);
  const byModel = modelDirs.flatMap((modelDir) => {
    const latest = directories(join(armDir, modelDir)).at(-1);
    return latest ? scenarioDirsIn(join(armDir, modelDir, latest), arm, modelDir) : [];
  });
  if (!singleModelRun) return byModel;
  const runDir = join(armDir, singleModelRun);
  return [...byModel, ...scenarioDirsIn(runDir, arm, modelOfRun(runDir))];
}

export const latestResults = (
  resultsDir: string,
  arm: string,
  onUnreadable?: (where: Omit<ScenarioDir, "dir">) => void,
): ScenarioResult[] =>
  latestScenarioDirs(resultsDir, arm).flatMap(({ dir, ...where }) => {
    const path = join(dir, "summary.json");
    const result = scenarioResult(dir, readSummary(path, onUnreadable !== undefined));
    if (!result && onUnreadable && existsSync(path)) onUnreadable(where);
    return result ? [{ ...where, ...result }] : [];
  });

type RunDir = Omit<ScenarioDir, "dir"> & { run: string; dir: string };

export const latestRuns = (resultsDir: string, arm: string): RunDir[] =>
  latestScenarioDirs(resultsDir, arm).flatMap(({ dir, ...where }) =>
    runDirectories(dir).map((run) => ({ ...where, run, dir: join(dir, run) })),
  );

export function everyRun(resultsDir: string, arm: string): RunDir[] {
  const armDir = join(resultsDir, arm);
  const { modelDirs, singleModelRun } = armLayout(armDir);
  const single = singleModelRun ? [join(armDir, singleModelRun)] : [];
  return [
    ...modelDirs.flatMap((modelDir) =>
      directories(join(armDir, modelDir)).flatMap((batch) =>
        scenarioDirsIn(join(armDir, modelDir, batch), arm, modelDir),
      ),
    ),
    ...single.flatMap((runDir) => scenarioDirsIn(runDir, arm, modelOfRun(runDir))),
  ].flatMap(({ dir, ...where }) =>
    runDirectories(dir).map((run) => ({ ...where, run, dir: join(dir, run) })),
  );
}

export function onlyModelRun(resultsDir: string, arm: string): string | undefined {
  const armDir = join(resultsDir, arm);
  const { modelDirs, singleModelRun } = armLayout(armDir);
  if (modelDirs.length > 0 || !singleModelRun) return undefined;
  return modelOfRun(join(armDir, singleModelRun));
}

export const seconds = (duration: Mean | null): string =>
  duration ? `${duration.mean.toFixed(1)}s` : "-";

export const count = (value: Mean | null): string =>
  value ? Math.round(value.mean).toLocaleString("en-US") : "-";

export const average = (value: Mean | null): string => (value ? value.mean.toFixed(1) : "-");

const numberOr = (value: unknown, fallback: number): number =>
  typeof value === "number" ? value : fallback;

function mergedSummary(first: unknown, second: unknown): Record<string, unknown> {
  const a = isRecord(first) ? first : {};
  const b = isRecord(second) ? second : {};
  const totalRuns = numberOr(a.totalRuns, 0) + numberOr(b.totalRuns, 0);
  const passedRuns = numberOr(a.passedRuns, 0) + numberOr(b.passedRuns, 0);
  const duration = combinedMean([
    { runs: numberOr(a.totalRuns, 0), mean: numberOr(a.meanDuration, 0) },
    { runs: numberOr(b.totalRuns, 0), mean: numberOr(b.meanDuration, 0) },
  ]);
  const usageA = isRecord(a.usage) ? a.usage : {};
  const usageB = isRecord(b.usage) ? b.usage : {};
  const tokens = combinedMean([tokensIn(usageA), tokensIn(usageB)]);
  return {
    ...a,
    totalRuns,
    passedRuns,
    passRate: totalRuns > 0 ? `${Math.round((passedRuns / totalRuns) * 100)}%` : "0%",
    meanDuration: duration?.mean ?? 0,
    usage: {
      runsWithUsage: tokens?.runs ?? 0,
      totalTokens: numberOr(usageA.totalTokens, 0) + numberOr(usageB.totalTokens, 0),
      meanTotalTokens: tokens?.mean ?? 0,
    },
  };
}

export function mergeRepetitionsIntoTheEarliestRun(modelDir: string): void {
  const [first, ...later] = directories(modelDir);
  if (first === undefined) return;
  for (const folder of later) {
    for (const scenario of directories(join(modelDir, folder))) {
      const from = join(modelDir, folder, scenario);
      const into = join(modelDir, first, scenario);
      if (!existsSync(into)) {
        renameSync(from, into);
        continue;
      }
      const offset = runDirectories(into).length;
      runDirectories(from).forEach((run, index) =>
        renameSync(join(from, run), join(into, `run-${offset + index + 1}`)),
      );
      const summary = mergedSummary(
        readJson(join(into, "summary.json")),
        readJson(join(from, "summary.json")),
      );
      writeFileSync(join(into, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
    }
    rmSync(join(modelDir, folder), { recursive: true, force: true });
  }
}
