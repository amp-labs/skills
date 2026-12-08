import {
  average,
  combinedMean,
  count,
  latestResults,
  type Mean,
  type ScenarioResult,
  seconds,
} from "../lib/results.ts";
import type { Counts } from "../lib/fisher.ts";

type Costs = { duration: Mean | null; tokens: Mean | null; toolCalls: Mean | null };

type Comparison = {
  arm: string;
  main: Counts;
  branch: Counts;
  mainCosts: Costs;
  branchCosts: Costs;
  mainWorkloads: number;
  branchWorkloads: number;
  onlyOnBranch: number;
  onlyOnMain: number;
};

const workload = ({ modelDir, scenario }: ScenarioResult): string => `${modelDir}/${scenario}`;

const totals = (results: ScenarioResult[]): Counts =>
  results.reduce(
    (sum, result) => ({
      passed: sum.passed + result.passedRuns,
      total: sum.total + result.totalRuns,
    }),
    { passed: 0, total: 0 },
  );

const costs = (results: ScenarioResult[]): Costs => ({
  duration: combinedMean(results.map((result) => result.duration)),
  tokens: combinedMean(results.map((result) => result.tokens)),
  toolCalls: combinedMean(results.map((result) => result.toolCalls)),
});

function compare(branchDir: string, mainDir: string, arm: string): Comparison {
  const mainResults = latestResults(mainDir, arm);
  const branchResults = latestResults(branchDir, arm);
  const onMain = new Set(mainResults.map(workload));
  const onBranch = new Set(branchResults.map(workload));
  const inBoth = (result: ScenarioResult): boolean =>
    onMain.has(workload(result)) && onBranch.has(workload(result));
  const sharedMain = mainResults.filter(inBoth);
  const sharedBranch = branchResults.filter(inBoth);
  return {
    arm,
    main: totals(sharedMain),
    branch: totals(sharedBranch),
    mainCosts: costs(sharedMain),
    branchCosts: costs(sharedBranch),
    mainWorkloads: onMain.size,
    branchWorkloads: onBranch.size,
    onlyOnBranch: onBranch.size - sharedBranch.length,
    onlyOnMain: onMain.size - sharedMain.length,
  };
}

const rate = ({ passed, total }: Counts) => `${passed}/${total}`;

function compared(comparison: Comparison): string {
  if (comparison.branchWorkloads === 0) return "no results";
  if (comparison.mainWorkloads === 0) return "no baseline";
  if (comparison.main.total === 0 || comparison.branch.total === 0) return "nothing in common";
  return `${rate(comparison.main)} → ${rate(comparison.branch)}`;
}

function notCompared({ onlyOnBranch, onlyOnMain }: Comparison): string {
  const parts: string[] = [];
  if (onlyOnBranch > 0) parts.push(`${onlyOnBranch} on this branch`);
  if (onlyOnMain > 0) parts.push(`${onlyOnMain} on main`);
  return parts.join(", ") || "-";
}

const sides = (main: Mean | null, branch: Mean | null, format: (value: Mean | null) => string) =>
  main || branch ? `${format(main)} → ${format(branch)}` : "-";

const costColumns = ({ mainCosts: main, branchCosts: branch }: Comparison): string =>
  [
    sides(main.duration, branch.duration, seconds),
    sides(main.tokens, branch.tokens, count),
    sides(main.toolCalls, branch.toolCalls, average),
  ].join(" | ");

const [branchResults, mainResults, ...arms] = process.argv.slice(2);
if (!branchResults || !mainResults || arms.length === 0) {
  process.stderr.write("Usage: compare-results.ts <branch results> <main results> <arm>...\n");
  process.exit(1);
}

const rows = arms.map((arm) => compare(branchResults, mainResults, arm));

const table = [
  "| Arm | Runs passed, main → branch | Not compared | Mean time, main → branch | Mean tokens, main → branch | Mean tool calls, main → branch |",
  "| --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (row) => `| ${row.arm} | ${compared(row)} | ${notCompared(row)} | ${costColumns(row)} |`,
  ),
];
process.stdout.write(`${table.join("\n")}\n`);
