import { existsSync, readdirSync, readFileSync } from "node:fs";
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

function scenarioResult(
  scenarioDir: string,
): Omit<ScenarioResult, "arm" | "modelDir" | "scenario"> | null {
  const summary = readJson(join(scenarioDir, "summary.json"));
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

const resultsIn = (runDir: string, arm: string, modelDir: string): ScenarioResult[] =>
  directories(runDir).flatMap((scenario) => {
    const result = scenarioResult(join(runDir, scenario));
    return result ? [{ arm, modelDir, scenario, ...result }] : [];
  });

function armLayout(armDir: string): { modelDirs: string[]; singleModelRun: string | undefined } {
  const children = directories(armDir);
  return {
    modelDirs: children.filter((name) => !holdsScenarioResults(join(armDir, name))),
    singleModelRun: children.filter((name) => holdsScenarioResults(join(armDir, name))).at(-1),
  };
}

export function latestResults(resultsDir: string, arm: string): ScenarioResult[] {
  const armDir = join(resultsDir, arm);
  const { modelDirs, singleModelRun } = armLayout(armDir);
  const byModel = modelDirs.flatMap((modelDir) => {
    const latest = directories(join(armDir, modelDir)).at(-1);
    return latest ? resultsIn(join(armDir, modelDir, latest), arm, modelDir) : [];
  });
  if (!singleModelRun) return byModel;
  const runDir = join(armDir, singleModelRun);
  return [...byModel, ...resultsIn(runDir, arm, modelOfRun(runDir))];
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
