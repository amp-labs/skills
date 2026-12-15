import { expect, test } from "vite-plus/test";
import { type Counts, probabilityOfDropAtLeastThisLarge } from "../lib/fisher.ts";

function binomialRow(n: number): bigint[] {
  const row = [1n];
  for (let k = 0; k < n; k++) row.push(((row[k] ?? 0n) * BigInt(n - k)) / BigInt(k + 1));
  return row;
}

function exactProbability(main: Counts, branch: Counts): number {
  const passed = main.passed + branch.passed;
  const total = main.total + branch.total;
  const passedRow = binomialRow(passed);
  const failedRow = binomialRow(total - passed);
  let numerator = 0n;
  for (let k = 0; k <= branch.passed; k++)
    numerator += (passedRow[k] ?? 0n) * (failedRow[branch.total - k] ?? 0n);
  const denominator = binomialRow(total)[branch.total] ?? 0n;
  const shift = denominator.toString(2).length - numerator.toString(2).length + 64;
  return Number((numerator << BigInt(shift)) / denominator) * 2 ** -shift;
}

function expectExact(main: Counts, branch: Counts): void {
  const exact = exactProbability(main, branch);
  const probability = probabilityOfDropAtLeastThisLarge(main, branch);
  expect(Math.abs(probability - exact), JSON.stringify({ main, branch })).toBeLessThanOrEqual(
    exact * 1e-9,
  );
}

test("matches the exact probability on every table with up to 12 runs a side", () => {
  for (let total = 1; total <= 12; total++)
    for (let mainPassed = 0; mainPassed <= total; mainPassed++)
      for (let branchPassed = 0; branchPassed <= total; branchPassed++)
        expectExact({ passed: mainPassed, total }, { passed: branchPassed, total });
});

test("matches the exact probability past the run counts where the direct sum overflowed", () => {
  for (const total of [540, 2000])
    for (const rate of [0.5, 0.85, 1])
      for (const drop of [0, 0.02, 0.06]) {
        const passed = Math.round(total * rate);
        expectExact(
          { passed, total },
          { passed: Math.max(0, passed - Math.round(total * drop)), total },
        );
      }
});
