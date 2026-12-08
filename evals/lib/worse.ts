import { choose, type Counts } from "./fisher.ts";
import { type CheckedRun, isInvalid } from "./gate.ts";
import type { Side } from "./plan.ts";

export const falseAlarmBudget = 0.02;

export type Cell = Record<Side, Counts>;

export type Drop = {
  main: Counts;
  branch: Counts;
  drop: number;
  low: number;
  high: number;
};

export type ArmComparison = {
  arm: string;
  cells: number;
  drop: Drop;
  p: number;
  significance: number;
  complete: boolean;
  worse: boolean;
};

const failures = ({ passed, total }: Counts): number => total - passed;

function branchFailuresIfNothingChanged({ branch, main }: Cell): number[] {
  const failed = failures(branch) + failures(main);
  const ways = choose(branch.total + main.total, failed);
  return Array.from(
    { length: Math.min(failed, branch.total) + 1 },
    (_, k) => (choose(branch.total, k) * choose(main.total, failed - k)) / ways,
  );
}

function convolve(left: number[], right: number[]): number[] {
  const sums = Array.from({ length: left.length + right.length - 1 }, () => 0);
  for (const [i, a] of left.entries())
    for (const [j, b] of right.entries()) sums[i + j] = (sums[i + j] ?? 0) + a * b;
  return sums;
}

export function probabilityOfThisManyBranchFailures(cells: Cell[]): number {
  const observed = cells.reduce((sum, cell) => sum + failures(cell.branch), 0);
  const distribution = cells.map(branchFailuresIfNothingChanged).reduce(convolve, [1]);
  const tail = distribution.slice(observed).reduce((sum, chance) => sum + chance, 0);
  return Math.min(1, tail);
}

const z = 1.959963984540054;

function wilson({ passed, total }: Counts): { rate: number; low: number; high: number } {
  if (total === 0) return { rate: 0, low: 0, high: 1 };
  const rate = passed / total;
  const centre = (rate + (z * z) / (2 * total)) / (1 + (z * z) / total);
  const half =
    (z / (1 + (z * z) / total)) *
    Math.sqrt((rate * (1 - rate)) / total + (z * z) / (4 * total * total));
  return { rate, low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

const add = (a: Counts, b: Counts): Counts => ({
  passed: a.passed + b.passed,
  total: a.total + b.total,
});

export function overallDrop(cells: Cell[]): Drop {
  const none = { passed: 0, total: 0 };
  const main = cells.map((cell) => cell.main).reduce(add, none);
  const branch = cells.map((cell) => cell.branch).reduce(add, none);
  const before = wilson(main);
  const after = wilson(branch);
  const drop = before.rate - after.rate;
  return {
    main,
    branch,
    drop,
    low: drop - Math.hypot(before.rate - before.low, after.high - after.rate),
    high: drop + Math.hypot(before.high - before.rate, after.rate - after.low),
  };
}

function countsOf(runs: CheckedRun[], side: Side): Counts {
  const usable = runs.filter((run) => run.side === side && !isInvalid(run));
  return {
    passed: usable.filter((run) => run.outcome === "passed").length,
    total: usable.length,
  };
}

export const significanceFor = (arms: number): number => falseAlarmBudget / Math.max(1, arms);

export function compareArms(runs: CheckedRun[]): ArmComparison[] {
  const cellsByArm = new Map<string, Map<string, CheckedRun[]>>();
  for (const run of runs) {
    const cells = cellsByArm.get(run.arm) ?? new Map<string, CheckedRun[]>();
    const key = [run.model, run.scenario].join("\n");
    cells.set(key, [...(cells.get(key) ?? []), run]);
    cellsByArm.set(run.arm, cells);
  }
  const onBothSides = (each: CheckedRun[]): boolean =>
    (["branch", "main"] satisfies Side[]).every((side) => each.some((run) => run.side === side));
  const arms = [...cellsByArm]
    .map(([arm, cellRuns]) => ({ arm, compared: [...cellRuns.values()].filter(onBothSides) }))
    .filter(({ compared }) => compared.length > 0);
  const significance = significanceFor(arms.length);
  return arms.map(({ arm, compared }) => {
    const cells = compared.map((each) => ({
      branch: countsOf(each, "branch"),
      main: countsOf(each, "main"),
    }));
    const complete = compared.every((each) => each.every((run) => !isInvalid(run)));
    const p = probabilityOfThisManyBranchFailures(cells);
    return {
      arm,
      cells: cells.length,
      drop: overallDrop(cells),
      p,
      significance,
      complete,
      worse: complete && p <= significance,
    };
  });
}
