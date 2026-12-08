import { confirmation, confirmationPlan, type Flag } from "./collapse.ts";
import { choose, type Counts } from "./fisher.ts";
import { type CheckedRun, isInvalid } from "./gate.ts";
import type { PlannedCell, Side } from "./plan.ts";

export const worseRule = { falseAlarmBudget: 0.02, firstLookShare: 0.2, futility: 0.4 };
export const secondStageRuns = confirmation.rounds * confirmation.runsPerRound;

export type Boundaries = { firstLook: number; futility: number; overall: number };

export const boundariesFor = (arms: number): Boundaries => {
  const overall = worseRule.falseAlarmBudget / Math.max(1, arms);
  return { firstLook: overall * worseRule.firstLookShare, futility: worseRule.futility, overall };
};

export type Cell = Record<Side, Counts>;

export type Drop = { main: Counts; branch: Counts; drop: number; low: number; high: number };

type Pair = { model: string; scenario: string };

export type FirstLook = {
  arm: string;
  pairs: Pair[];
  cells: Cell[];
  p: number;
  boundaries: Boundaries;
  complete: boolean;
  next: "worse" | "no drop" | "second stage" | "not decided";
};

export type ArmVerdict = {
  look: FirstLook;
  second: Cell[] | null;
  drop: Drop;
  p: number;
  result: "worse" | "no drop" | "not decided" | "not rerun";
};

const sides: Side[] = ["branch", "main"];

const failures = ({ passed, total }: Counts): number => total - passed;

const branchFailures = (cells: Cell[]): number =>
  cells.reduce((sum, cell) => sum + failures(cell.branch), 0);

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

const ifNothingChanged = (cells: Cell[]): number[] =>
  cells.map(branchFailuresIfNothingChanged).reduce(convolve, [1]);

const atLeast = (distribution: number[], failed: number): number =>
  Math.min(
    1,
    distribution.slice(Math.max(0, failed)).reduce((sum, chance) => sum + chance, 0),
  );

export const probabilityOfThisManyBranchFailures = (cells: Cell[]): number =>
  atLeast(ifNothingChanged(cells), branchFailures(cells));

export function probabilityAfterTwoLooks(
  first: Cell[],
  second: Cell[],
  { firstLook, futility }: Boundaries,
): number {
  const before = ifNothingChanged(first);
  const after = ifNothingChanged(second);
  const failed = branchFailures(first) + branchFailures(second);
  return Math.min(
    1,
    before.reduce((sum, chance, firstFailed) => {
      const p = atLeast(before, firstFailed);
      if (p <= firstLook) return sum + chance;
      if (p <= futility) return sum + chance * atLeast(after, failed - firstFailed);
      return sum;
    }, 0),
  );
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

const none: Counts = { passed: 0, total: 0 };

export const totals = (cells: Cell[]): Cell => ({
  branch: cells.map((cell) => cell.branch).reduce(add, none),
  main: cells.map((cell) => cell.main).reduce(add, none),
});

export function overallDrop(cells: Cell[]): Drop {
  const { main, branch } = totals(cells);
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

const keyOf = (arm: string, { model, scenario }: Pair): string => [arm, model, scenario].join("\n");

function cellsOf(runs: CheckedRun[]): Map<string, Map<string, CheckedRun[]>> {
  const byArm = new Map<string, Map<string, CheckedRun[]>>();
  for (const run of runs) {
    const cells = byArm.get(run.arm) ?? new Map<string, CheckedRun[]>();
    const key = keyOf(run.arm, run);
    cells.set(key, [...(cells.get(key) ?? []), run]);
    byArm.set(run.arm, cells);
  }
  return byArm;
}

const cellOf = (runs: CheckedRun[]): Cell => ({
  branch: countsOf(runs, "branch"),
  main: countsOf(runs, "main"),
});

function nextStep(p: number, complete: boolean, boundaries: Boundaries): FirstLook["next"] {
  if (!complete) return "not decided";
  if (p <= boundaries.firstLook) return "worse";
  return p <= boundaries.futility ? "second stage" : "no drop";
}

export function firstLook(runs: CheckedRun[]): FirstLook[] {
  const arms = [...cellsOf(runs)]
    .map(([arm, cells]) => ({
      arm,
      compared: [...cells.values()].filter((each) =>
        sides.every((side) => each.some((run) => run.side === side)),
      ),
    }))
    .filter(({ compared }) => compared.length > 0);
  const boundaries = boundariesFor(arms.length);
  return arms.map(({ arm, compared }) => {
    const cells = compared.map(cellOf);
    const complete = compared.every((each) => each.every((run) => !isInvalid(run)));
    const p = probabilityOfThisManyBranchFailures(cells);
    return {
      arm,
      pairs: compared.flatMap(([run]) =>
        run ? [{ model: run.model, scenario: run.scenario }] : [],
      ),
      cells,
      p,
      boundaries,
      complete,
      next: nextStep(p, complete, boundaries),
    };
  });
}

export const secondStagePlan = (looks: FirstLook[]): PlannedCell[] =>
  looks
    .filter((look) => look.next === "second stage")
    .flatMap(({ arm, pairs }) =>
      pairs.flatMap((pair) => sides.map((side) => ({ side, arm, ...pair, runs: secondStageRuns }))),
    );

export function judgeArm(look: FirstLook, secondRuns: CheckedRun[], rerun: boolean): ArmVerdict {
  const firstOnly = { look, second: null, drop: overallDrop(look.cells), p: look.p };
  if (look.next !== "second stage") return { ...firstOnly, result: look.next };
  if (!rerun) return { ...firstOnly, result: "not rerun" };
  const cells = cellsOf(secondRuns.filter((run) => run.arm === look.arm)).get(look.arm);
  const runsOf = (pair: Pair): CheckedRun[] => cells?.get(keyOf(look.arm, pair)) ?? [];
  const second = look.pairs.map((pair) => cellOf(runsOf(pair)));
  const complete = look.pairs.every((pair) => {
    const runs = runsOf(pair);
    return runs.length === sides.length * secondStageRuns && runs.every((run) => !isInvalid(run));
  });
  const p = probabilityAfterTwoLooks(look.cells, second, look.boundaries);
  const both = look.cells.map((cell, index) => {
    const more = second[index] ?? { branch: none, main: none };
    return { branch: add(cell.branch, more.branch), main: add(cell.main, more.main) };
  });
  return {
    look,
    second,
    drop: overallDrop(both),
    p,
    result: !complete ? "not decided" : p <= look.boundaries.overall ? "worse" : "no drop",
  };
}

export function rerunPlan(flags: Flag[], looks: FirstLook[]): PlannedCell[] {
  const cells = new Map<string, PlannedCell>();
  for (const cell of [...confirmationPlan(flags), ...secondStagePlan(looks)])
    cells.set([cell.side, cell.arm, cell.model, cell.scenario].join("\n"), cell);
  return [...cells.values()];
}
