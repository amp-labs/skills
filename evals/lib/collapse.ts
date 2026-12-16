import {
  type Counts,
  isBelow,
  type Probability,
  probabilityOfDropAtLeastThisLarge,
  toNumber,
} from "./fisher.ts";
import { type CheckedRun, isInvalid } from "./gate.ts";
import type { PlannedCell, Side } from "./plan.ts";

export const confirmation = { rounds: 2, runsPerRound: 3 };
export const collapseSignificance: Probability = { numerator: 1n, denominator: 200n };
const cellDrop = 2;
const scenarioDrop = 3;

export type Flag = { kind: "cell" | "scenario"; arm: string; scenario: string; models: string[] };

export type Judged = {
  flag: Flag;
  first: Record<Side, Counts>;
  all: Record<Side, Counts>;
  p: number;
  complete: boolean;
  collapsed: boolean;
};

const sides: Side[] = ["branch", "main"];

const add = (a: Counts, b: Counts): Counts => ({
  passed: a.passed + b.passed,
  total: a.total + b.total,
});

const failures = ({ passed, total }: Counts): number => total - passed;

function countsOf(runs: CheckedRun[], side: Side): Counts {
  const usable = runs.filter((run) => run.side === side && !isInvalid(run));
  return {
    passed: usable.filter((run) => run.outcome === "passed").length,
    total: usable.length,
  };
}

const sideCounts = (runs: CheckedRun[]): Record<Side, Counts> => ({
  branch: countsOf(runs, "branch"),
  main: countsOf(runs, "main"),
});

const drop = (counts: Record<Side, Counts>): number =>
  failures(counts.branch) - failures(counts.main);

const inFlag =
  (flag: Flag) =>
  (run: Pick<CheckedRun, "arm" | "model" | "scenario">): boolean =>
    run.arm === flag.arm && run.scenario === flag.scenario && flag.models.includes(run.model);

export function collapseFlags(runs: CheckedRun[]): Flag[] {
  const cells = new Map<string, CheckedRun[]>();
  for (const run of runs) {
    const key = [run.arm, run.model, run.scenario].join("\n");
    cells.set(key, [...(cells.get(key) ?? []), run]);
  }
  const compared = [...cells.values()].flatMap((cellRuns) => {
    const [first] = cellRuns;
    const sides = new Set(cellRuns.map((run) => run.side));
    return first && sides.has("branch") && sides.has("main")
      ? [{ arm: first.arm, model: first.model, scenario: first.scenario, runs: cellRuns }]
      : [];
  });
  const cellFlags: Flag[] = compared
    .filter((cell) => drop(sideCounts(cell.runs)) >= cellDrop)
    .map(({ arm, model, scenario }) => ({ kind: "cell", arm, scenario, models: [model] }));
  const scenarios = new Map<string, typeof compared>();
  for (const cell of compared) {
    const key = [cell.arm, cell.scenario].join("\n");
    scenarios.set(key, [...(scenarios.get(key) ?? []), cell]);
  }
  const scenarioFlags: Flag[] = [...scenarios.values()].flatMap((scenarioCells) => {
    const [first] = scenarioCells;
    if (!first || scenarioCells.length < 2) return [];
    const counts = sideCounts(scenarioCells.flatMap((cell) => cell.runs));
    if (drop(counts) < scenarioDrop) return [];
    const models = scenarioCells.map((cell) => cell.model);
    return [{ kind: "scenario", arm: first.arm, scenario: first.scenario, models }];
  });
  return [...cellFlags, ...scenarioFlags];
}

export const brokeAHardRule = (runs: CheckedRun[]): boolean =>
  runs.some((run) => run.side === "branch" && run.hardRules.length > 0);

export function confirmationPlan(flags: Flag[]): PlannedCell[] {
  const runs = confirmation.rounds * confirmation.runsPerRound;
  const cells = new Map<string, Omit<PlannedCell, "side" | "runs">>();
  for (const { arm, scenario, models } of flags)
    for (const model of models)
      cells.set([arm, model, scenario].join("\n"), { arm, model, scenario });
  return [...cells.values()].flatMap((cell) => sides.map((side) => ({ side, ...cell, runs })));
}

export function judge(flag: Flag, first: CheckedRun[], confirmed: CheckedRun[]): Judged {
  const firstRuns = first.filter(inFlag(flag));
  const confirmationRuns = confirmed.filter(inFlag(flag));
  const complete = [...firstRuns, ...confirmationRuns].every((run) => !isInvalid(run));
  const before = sideCounts(firstRuns);
  const after = sideCounts(confirmationRuns);
  const all = { branch: add(before.branch, after.branch), main: add(before.main, after.main) };
  const p =
    all.branch.total > 0 && all.main.total > 0
      ? probabilityOfDropAtLeastThisLarge(all.main, all.branch)
      : { numerator: 1n, denominator: 1n };
  return {
    flag,
    first: before,
    all,
    p: toNumber(p),
    complete,
    collapsed: complete && isBelow(p, collapseSignificance),
  };
}
