import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { latestResults, mergeRepetitionsIntoTheEarliestRun } from "../lib/results.ts";

function repetition(
  modelDir: string,
  folder: string,
  scenarios: Record<string, { passed: boolean; seconds: number; tokens: number; tools: number }>,
): void {
  for (const [scenario, run] of Object.entries(scenarios)) {
    const dir = join(modelDir, folder, scenario);
    mkdirSync(join(dir, "run-1"), { recursive: true });
    writeFileSync(
      join(dir, "summary.json"),
      JSON.stringify({
        totalRuns: 1,
        passedRuns: run.passed ? 1 : 0,
        passRate: run.passed ? "100%" : "0%",
        meanDuration: run.seconds,
        usage: { runsWithUsage: 1, totalTokens: run.tokens, meanTotalTokens: run.tokens },
      }),
    );
    writeFileSync(
      join(dir, "run-1", "result.json"),
      JSON.stringify({ o11y: { totalToolCalls: run.tools } }),
    );
  }
}

test("folds three one-run repetitions into one run with three attempts per scenario", () => {
  const resultsDir = mkdtempSync(join(tmpdir(), "merge-repetitions-"));
  const modelDir = join(resultsDir, "claude-design", "claude-haiku-5-5");
  repetition(modelDir, "2026-12-04T10-00-00.000Z", {
    "01-a": { passed: true, seconds: 100, tokens: 1000, tools: 10 },
    "02-b": { passed: false, seconds: 200, tokens: 2000, tools: 20 },
  });
  repetition(modelDir, "2026-12-04T11-00-00.000Z", {
    "01-a": { passed: false, seconds: 300, tokens: 3000, tools: 30 },
    "02-b": { passed: true, seconds: 400, tokens: 4000, tools: 40 },
  });
  repetition(modelDir, "2026-12-04T12-00-00.000Z", {
    "01-a": { passed: true, seconds: 200, tokens: 2000, tools: 20 },
  });

  mergeRepetitionsIntoTheEarliestRun(modelDir);

  expect(readdirSync(modelDir)).toEqual(["2026-12-04T10-00-00.000Z"]);
  expect(readdirSync(join(modelDir, "2026-12-04T10-00-00.000Z", "01-a")).sort()).toEqual([
    "run-1",
    "run-2",
    "run-3",
    "summary.json",
  ]);
  expect(latestResults(resultsDir, "claude-design")).toEqual([
    {
      arm: "claude-design",
      modelDir: "claude-haiku-5-5",
      scenario: "01-a",
      passedRuns: 2,
      totalRuns: 3,
      duration: { runs: 3, mean: 200 },
      tokens: { runs: 3, mean: 2000 },
      toolCalls: { runs: 3, mean: 20 },
    },
    {
      arm: "claude-design",
      modelDir: "claude-haiku-5-5",
      scenario: "02-b",
      passedRuns: 1,
      totalRuns: 2,
      duration: { runs: 2, mean: 300 },
      tokens: { runs: 2, mean: 3000 },
      toolCalls: { runs: 2, mean: 30 },
    },
  ]);
});
