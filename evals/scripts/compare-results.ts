import {
  average,
  combinedMean,
  count,
  latestResults,
  type Mean,
  type ScenarioResult,
  seconds,
} from "../lib/results.ts";
import {
  type Counts,
  isBelow,
  type Probability,
  probabilityOfDropAtLeastThisLarge,
  toNumber,
} from "../lib/fisher.ts";
import { countsTowardGate, isControl } from "../lib/gate.ts";

const significance: Probability = { numerator: 1n, denominator: 20n };

type Costs = { duration: Mean | null; tokens: Mean | null; toolCalls: Mean | null };

type Comparison = {
  arm: string;
  main: Counts;
  branch: Counts;
  mainCosts: Costs;
  branchCosts: Costs;
  unreadable: number;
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
  let unreadable = 0;
  const onUnreadable = isControl(arm)
    ? () => {
        unreadable++;
      }
    : undefined;
  const mainResults = latestResults(mainDir, arm, onUnreadable);
  const branchResults = latestResults(branchDir, arm, onUnreadable);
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
    unreadable,
    mainWorkloads: onMain.size,
    branchWorkloads: onBranch.size,
    onlyOnBranch: onBranch.size - sharedBranch.length,
    onlyOnMain: onMain.size - sharedMain.length,
  };
}

const rate = ({ passed, total }: Counts) => `${passed}/${total}`;

function verdict(comparison: Comparison, p: Probability | null): string {
  const { main, branch } = comparison;
  if (comparison.branchWorkloads === 0) return "no results";
  if (comparison.mainWorkloads === 0) return "no baseline";
  if (p === null) return "nothing in common";
  if (isBelow(p, significance)) return "**dropped**";
  if (branch.passed / branch.total < main.passed / main.total) return "lower, not significant";
  return "ok";
}

function notCompared({ onlyOnBranch, onlyOnMain, unreadable }: Comparison): string {
  const parts: string[] = [];
  if (unreadable) parts.push(`${unreadable} unreadable`);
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

const rows = arms.map((arm) => {
  const comparison = compare(branchResults, mainResults, arm);
  const p =
    comparison.main.total && comparison.branch.total
      ? probabilityOfDropAtLeastThisLarge(comparison.main, comparison.branch)
      : null;
  const label = isControl(arm) ? " (report only)" : "";
  return { ...comparison, p, verdict: verdict(comparison, p) + label };
});

const table = [
  "| Arm | main | branch | p | Verdict | Not compared | Mean time, main → branch | Mean tokens, main → branch | Mean tool calls, main → branch |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (row) =>
      `| ${row.arm} | ${rate(row.main)} | ${rate(row.branch)} | ${row.p ? toNumber(row.p).toFixed(3) : "-"} | ${row.verdict} | ${notCompared(row)} | ${costColumns(row)} |`,
  ),
];
process.stdout.write(`${table.join("\n")}\n`);
if (rows.some((row) => countsTowardGate(row) && row.p !== null && isBelow(row.p, significance)))
  process.exitCode = 1;
