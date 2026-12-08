import { expect, test } from "vite-plus/test";
import { collapseFlags, confirmation, judge } from "../lib/collapse.ts";
import type { CheckedRun } from "../lib/gate.ts";
import type { Side } from "../lib/plan.ts";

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

const percent = (value: number): string =>
  `${value < 0.01 ? (value * 100).toPrecision(2) : (value * 100).toFixed(1)}%`;

test("the collapse rule's false-alarm rate and power", async () => {
  const lines = [
    `First runs ${firstRuns} per side per model, then ${reruns} more per side for each flagged cell.`,
    "",
    "| Flag | main pass rate | branch pass rate | Flagged | Confirmed collapse |",
    "| --- | --- | --- | --- | --- |",
  ];
  const rates: Record<string, number> = {};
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
      if (main === branch) rates[`${kind} ${main}`] = confirmed;
      lines.push(
        `| ${kind === "cell" ? "one model" : "all 3 models"} | ${main} | ${branch} | ${percent(flagged)} | ${percent(confirmed)} |`,
      );
    }
  lines.push("", "Chance that a change which alters nothing fails the gate on a collapse:", "");
  for (const arms of [4, 6]) {
    const cells = arms * 30;
    const scenarios = arms * 10;
    for (const baseline of [0.88, 0.7]) {
      const pass =
        (1 - (rates[`cell ${baseline}`] ?? 0)) ** cells *
        (1 - (rates[`scenario ${baseline}`] ?? 0)) ** scenarios;
      lines.push(
        `- ${arms} arms (${cells} cells, ${scenarios} scenarios), ${baseline} everywhere: ${percent(1 - pass)}`,
      );
    }
  }
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/collapse-rule.txt");
});
