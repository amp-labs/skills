import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { collapseFlags, confirmation, judge } from "../lib/collapse.ts";
import type { CheckedRun } from "../lib/gate.ts";
import type { Side } from "../lib/plan.ts";
import { directories, latestResults } from "../lib/results.ts";

const firstRuns = 3;
const reruns = confirmation.rounds * confirmation.runsPerRound;
const models = ["model-a", "model-b", "model-c"];

function choose(n: number, k: number): number {
  let value = 1;
  for (let i = 1; i <= k; i++) value = (value * (n - k + i)) / i;
  return value;
}

const binomial = (n: number, k: number, p: number): number =>
  choose(n, k) * p ** k * (1 - p) ** (n - k);

const split = (passed: number, cells: number, size: number): number[] =>
  Array.from({ length: cells }, (_, index) => Math.max(0, Math.min(size, passed - index * size)));

function runsOf(side: Side, model: string, passed: number, total: number): CheckedRun[] {
  return Array.from({ length: total }, (_, index) => ({
    side,
    arm: "arm",
    model,
    scenario: "scenario",
    run: `run-${index + 1}`,
    outcome: index < passed ? "passed" : "failed",
    hardRules: [],
  }));
}

function batch(cellModels: string[], main: number, branch: number, size: number): CheckedRun[] {
  const mainSplit = split(main, cellModels.length, size);
  const branchSplit = split(branch, cellModels.length, size);
  return cellModels.flatMap((model, index) => [
    ...runsOf("main", model, mainSplit[index] ?? 0, size),
    ...runsOf("branch", model, branchSplit[index] ?? 0, size),
  ]);
}

function probabilityOfConfirmedCollapse(
  cellModels: string[],
  kind: "cell" | "scenario",
  main: number,
  branch: number,
): { flagged: number; confirmed: number } {
  const first = firstRuns * cellModels.length;
  const more = reruns * cellModels.length;
  let flagged = 0;
  let confirmed = 0;
  for (let m1 = 0; m1 <= first; m1++)
    for (let b1 = 0; b1 <= first; b1++) {
      const firstBatch = batch(cellModels, m1, b1, firstRuns);
      const flag = collapseFlags(firstBatch).find((each) => each.kind === kind);
      if (!flag) continue;
      const chance = binomial(first, m1, main) * binomial(first, b1, branch);
      flagged += chance;
      for (let m2 = 0; m2 <= more; m2++)
        for (let b2 = 0; b2 <= more; b2++)
          if (judge(flag, firstBatch, batch(cellModels, m2, b2, reruns)).collapsed)
            confirmed += chance * binomial(more, m2, main) * binomial(more, b2, branch);
    }
  return { flagged, confirmed };
}

type Sums = { m1: number; b1: number; m2: number; b2: number; chance: number };

function convolve(left: Sums[], right: Sums[]): Sums[] {
  const sums = new Map<string, Sums>();
  for (const a of left)
    for (const b of right) {
      const m1 = a.m1 + b.m1;
      const b1 = a.b1 + b.b1;
      const m2 = a.m2 + b.m2;
      const b2 = a.b2 + b.b2;
      const key = [m1, b1, m2, b2].join(",");
      const known = sums.get(key);
      if (known) known.chance += a.chance * b.chance;
      else sums.set(key, { m1, b1, m2, b2, chance: a.chance * b.chance });
    }
  return [...sums.values()];
}

function cellHolds(rate: number): Sums[] {
  const oneModel = models.slice(0, 1);
  const holds: Sums[] = [];
  for (let m1 = 0; m1 <= firstRuns; m1++)
    for (let b1 = 0; b1 <= firstRuns; b1++) {
      const firstChance = binomial(firstRuns, m1, rate) * binomial(firstRuns, b1, rate);
      if (firstChance === 0) continue;
      const firstBatch = batch(oneModel, m1, b1, firstRuns);
      const [flag] = collapseFlags(firstBatch);
      for (let m2 = 0; m2 <= reruns; m2++)
        for (let b2 = 0; b2 <= reruns; b2++) {
          const chance = firstChance * binomial(reruns, m2, rate) * binomial(reruns, b2, rate);
          if (chance === 0) continue;
          if (flag && judge(flag, firstBatch, batch(oneModel, m2, b2, reruns)).collapsed) continue;
          holds.push({ m1, b1, m2, b2, chance });
        }
    }
  return holds;
}

function chanceAScenarioFailsTheGate(rates: number[]): number {
  const scenarioModels = models.slice(0, rates.length);
  const [first, ...rest] = rates.map(cellHolds);
  const everyCellHolds = rest.reduce(convolve, first ?? []);
  const holds = everyCellHolds.reduce((sum, { m1, b1, m2, b2, chance }) => {
    const firstBatch = batch(scenarioModels, m1, b1, firstRuns);
    const flag = collapseFlags(firstBatch).find((each) => each.kind === "scenario");
    const collapsed =
      flag && judge(flag, firstBatch, batch(scenarioModels, m2, b2, reruns)).collapsed;
    return collapsed ? sum : sum + chance;
  }, 0);
  return 1 - holds;
}

const percent = (value: number): string =>
  `${value < 0.01 ? (value * 100).toPrecision(2) : (value * 100).toFixed(1)}%`;

test("the collapse rule's false-alarm rate and power", async () => {
  const lines = [
    `First runs ${firstRuns} per side per model, then ${reruns} more per side for each flagged cell.`,
    "",
    "| Flag | main pass rate | branch pass rate | Flagged | Confirmed collapse |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const [kind, cellModels] of [
    ["cell", models.slice(0, 1)],
    ["scenario", models],
  ] as const)
    for (const { main, branch } of [
      { main: 0.88, branch: 0.88 },
      { main: 0.88, branch: 0.5 },
      { main: 0.88, branch: 0 },
      { main: 0.7, branch: 0.7 },
    ]) {
      const { flagged, confirmed } = probabilityOfConfirmedCollapse(
        [...cellModels],
        kind,
        main,
        branch,
      );
      lines.push(
        `| ${kind === "cell" ? "one model" : "all 3 models"} | ${main} | ${branch} | ${percent(flagged)} | ${percent(confirmed)} |`,
      );
    }
  lines.push(
    "",
    "Chance that a change which alters nothing fails the gate on a collapse, with every cell at the same pass rate:",
    "",
  );
  for (const baseline of [0.88, 0.7]) {
    const perScenario = chanceAScenarioFailsTheGate([baseline, baseline, baseline]);
    for (const arms of [4, 6])
      lines.push(
        `- ${arms} arms (${arms * 30} cells, ${arms * 10} scenarios), ${baseline}: ${percent(1 - (1 - perScenario) ** (arms * 10))}`,
      );
  }
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/collapse-rule.txt");
}, 60_000);

const realBaseline = fileURLToPath(new URL("fixtures/real-baseline/", import.meta.url));

test("the collapse rule's false-alarm rate on the pass rates of a real run", async () => {
  const estimates = [
    { name: "observed rate, k/n", rate: (passed: number, total: number) => passed / total },
    {
      name: "smoothed rate, (k+1)/(n+2)",
      rate: (passed: number, total: number) => (passed + 1) / (total + 2),
    },
  ];
  const arms = directories(realBaseline);
  const lines = [
    "Pass rates from the summaries of the full journeys run 47512288962, the arms a change to skills/ampersand runs.",
    "Each cell's rate is taken as the true rate on both sides.",
    "",
  ];
  for (const { name, rate } of estimates) {
    let holds = 1;
    const scenarios = arms.flatMap((arm) => {
      const results = latestResults(realBaseline, arm);
      return [...new Set(results.map((result) => result.scenario))].map((scenario) => ({
        arm,
        scenario,
        rates: results
          .filter((result) => result.scenario === scenario)
          .map((result) => rate(result.passedRuns, result.totalRuns)),
      }));
    });
    for (const { rates } of scenarios) holds *= 1 - chanceAScenarioFailsTheGate(rates);
    lines.push(
      `- ${name}: ${arms.join(", ")}, ${scenarios.length} scenarios on 3 models each: ${percent(1 - holds)} of changes that alter nothing fail the gate on a collapse`,
    );
  }
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot(
    "recordings/collapse-rule-real-baseline.txt",
  );
}, 120_000);
