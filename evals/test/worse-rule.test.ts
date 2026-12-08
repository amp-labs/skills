import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { collapseFlags, confirmationPlan, judge } from "../lib/collapse.ts";
import { type Counts, probabilityOfDropAtLeastThisLarge } from "../lib/fisher.ts";
import type { CheckedRun } from "../lib/gate.ts";
import type { PlannedCell, Side } from "../lib/plan.ts";
import { directories, latestResults } from "../lib/results.ts";
import {
  type ArmVerdict,
  boundariesFor,
  firstLook,
  judgeArm,
  rerunPlan,
  secondStageRuns,
  worseRule,
} from "../lib/worse.ts";

const realRuns = [
  { run: "47512288962", dir: "fixtures/real-baseline/" },
  { run: "48163772576", dir: "fixtures/second-real-baseline/" },
];
const firstRuns = 3;
const pooledSignificance = 0.05;
const drop = 0.1;
const prs = 20_000;

type RealCell = Omit<PlannedCell, "side" | "runs"> & Counts;

function realCells(): RealCell[] {
  const cells = new Map<string, RealCell>();
  for (const { dir } of realRuns) {
    const root = fileURLToPath(new URL(dir, import.meta.url));
    for (const arm of directories(root))
      for (const result of latestResults(root, arm)) {
        const model = result.modelDir;
        const key = [arm, model, result.scenario].join("\n");
        const known = cells.get(key) ?? {
          arm,
          model,
          scenario: result.scenario,
          passed: 0,
          total: 0,
        };
        cells.set(key, {
          ...known,
          passed: known.passed + result.passedRuns,
          total: known.total + result.totalRuns,
        });
      }
  }
  return [...cells.values()];
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type Truth = { cell: RealCell; rate: Record<Side, number> };

function draw(
  random: () => number,
  truths: Truth[],
  plan: Omit<PlannedCell, "side">[],
): CheckedRun[] {
  const truthOf = new Map(
    truths.map((truth) => [
      [truth.cell.arm, truth.cell.model, truth.cell.scenario].join("\n"),
      truth,
    ]),
  );
  return plan.flatMap((cell) => {
    const truth = truthOf.get([cell.arm, cell.model, cell.scenario].join("\n"));
    return (["branch", "main"] satisfies Side[]).flatMap((side) =>
      Array.from({ length: cell.runs }, (_, index) => ({
        side,
        arm: cell.arm,
        model: cell.model,
        scenario: cell.scenario,
        run: `run-${index + 1}`,
        outcome: random() < (truth?.rate[side] ?? 0) ? "passed" : "failed",
        hardRules: [],
      })),
    );
  });
}

type Outcome = {
  pooled: boolean;
  arms: ArmVerdict[];
  collapse: boolean;
  secondStages: number;
  runs: number;
  runsToday: number;
};

function pooledDrop(runs: CheckedRun[]): boolean {
  const arms = [...new Set(runs.map((run) => run.arm))];
  const counts = (arm: string, side: Side): Counts => {
    const sideRuns = runs.filter((run) => run.arm === arm && run.side === side);
    return {
      passed: sideRuns.filter((run) => run.outcome === "passed").length,
      total: sideRuns.length,
    };
  };
  return arms.some(
    (arm) =>
      probabilityOfDropAtLeastThisLarge(counts(arm, "main"), counts(arm, "branch")) <
      pooledSignificance,
  );
}

function gate(random: () => number, truths: Truth[]): Outcome {
  const plan = truths.map(({ cell }) => ({ ...cell, runs: firstRuns }));
  const runs = draw(random, truths, plan);
  const flags = collapseFlags(runs);
  const looks = firstLook(runs);
  const reruns = rerunPlan(flags, looks).filter((cell) => cell.side === "branch");
  const reran = draw(random, truths, reruns);
  return {
    pooled: pooledDrop(runs),
    arms: looks.map((look) => judgeArm(look, reran, true)),
    collapse: flags.some((flag) => judge(flag, runs, reran).collapsed),
    secondStages: looks.filter((look) => look.next === "second stage").length,
    runs: runs.length + reran.length,
    runsToday: runs.length + secondStageRuns * confirmationPlan(flags).length,
  };
}

const estimates = [
  { name: "observed, k/n", rate: ({ passed, total }: Counts) => passed / total },
  {
    name: "smoothed, (k+1)/(n+2)",
    rate: ({ passed, total }: Counts) => (passed + 1) / (total + 2),
  },
];

const percent = (value: number): string => `${(value * 100).toFixed(2)}%`;

test("the worse rule's false-alarm rate and power on the pass rates of two real runs", async () => {
  const cells = realCells();
  const arms = [...new Set(cells.map((cell) => cell.arm))];
  const passed = cells.reduce((sum, cell) => sum + cell.passed, 0);
  const total = cells.reduce((sum, cell) => sum + cell.total, 0);
  const boundaries = boundariesFor(arms.length);
  const unchanged: string[] = [];
  const changes = [
    { name: "nothing changes", lower: unchanged },
    { name: "every arm 10 points lower", lower: arms },
    ...arms.map((arm) => ({ name: `only ${arm} 10 points lower`, lower: [arm] })),
  ];
  const lines = [
    `Pass rates of each model and scenario from the full journeys runs ${realRuns.map(({ run }) => run).join(" and ")} combined: ${passed}/${total} passed, ${arms.join(" and ")}.`,
    `Each simulated pull request runs every cell ${firstRuns} times per side. 10 points lower means each cell's rate minus 0.1, floored at 0. ${prs} seeded pull requests per row.`,
    "",
    `- today: an arm passes significantly less often than main in a one-sided Fisher exact test over all its runs, p < ${pooledSignificance}`,
    `- worse: an arm fails more runs than main in a one-sided exact test conditional on each cell's failed runs. With ${arms.length} arms, worse at p ≤ ${boundaries.firstLook}, no drop at p > ${boundaries.futility}, else a second stage of ${secondStageRuns} more runs per side in every cell of the arm, worse at p ≤ ${boundaries.overall} over both stages. At most ${worseRule.falseAlarmBudget * 100}% for any pass rates.`,
    `- collapse: the collapse rule, with its ${secondStageRuns} more runs per side for each flagged cell; a cell both rules rerun runs once`,
    "",
    "Second stages counts the arms that run one, per arm. Runs counts both sides' runs per pull request, first and reruns, today and with this gate. The interval column is how often an arm's 95% interval for the drop holds its true drop, the mean over its cells of main's rate minus the branch's.",
    "",
    "| Rates | Change | today's drop test | today's gate, with collapse | worse | collapse | worse or collapse | Second stages | Runs today | Runs | Interval holds the true drop |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const [index, { name, rate }] of estimates.entries())
    for (const change of changes) {
      const random = seeded(index + 1);
      const truths = cells.map((cell) => {
        const main = rate(cell);
        return {
          cell,
          rate: { main, branch: change.lower.includes(cell.arm) ? Math.max(0, main - drop) : main },
        };
      });
      const trueDrop = new Map(
        arms.map((arm) => {
          const armTruths = truths.filter((truth) => truth.cell.arm === arm);
          const sum = armTruths.reduce((total, { rate }) => total + rate.main - rate.branch, 0);
          return [arm, sum / armTruths.length];
        }),
      );
      const counts = {
        pooled: 0,
        today: 0,
        worse: 0,
        collapse: 0,
        either: 0,
        secondStages: 0,
        runs: 0,
        runsToday: 0,
        held: 0,
      };
      for (let pr = 0; pr < prs; pr++) {
        const outcome = gate(random, truths);
        const worse = outcome.arms.some((arm) => arm.result === "worse");
        counts.pooled += Number(outcome.pooled);
        counts.today += Number(outcome.pooled || outcome.collapse);
        counts.worse += Number(worse);
        counts.collapse += Number(outcome.collapse);
        counts.either += Number(worse || outcome.collapse);
        counts.secondStages += outcome.secondStages;
        counts.runs += outcome.runs;
        counts.runsToday += outcome.runsToday;
        counts.held += outcome.arms.filter(({ look, drop: { low, high } }) => {
          const truth = trueDrop.get(look.arm) ?? 0;
          return low <= truth && truth <= high;
        }).length;
      }
      const rates = [counts.pooled, counts.today, counts.worse, counts.collapse, counts.either].map(
        (count) => percent(count / prs),
      );
      lines.push(
        `| ${name} | ${change.name} | ${rates.join(" | ")} | ${percent(counts.secondStages / (prs * arms.length))} | ${Math.round(counts.runsToday / prs)} | ${Math.round(counts.runs / prs)} | ${percent(counts.held / (prs * arms.length))} |`,
      );
    }
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/worse-rule.txt");
}, 600_000);
