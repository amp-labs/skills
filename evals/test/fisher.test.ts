import { expect, test } from "vite-plus/test";
import {
  type Counts,
  type Probability,
  isBelow,
  probabilityOfDropAtLeastThisLarge,
  toNumber,
} from "../lib/fisher.ts";

function binomialRow(n: number): bigint[] {
  const row = [1n];
  for (let k = 0; k < n; k++) row.push(((row[k] ?? 0n) * BigInt(n - k)) / BigInt(k + 1));
  return row;
}

function exactProbability(main: Counts, branch: Counts): Probability {
  const passed = main.passed + branch.passed;
  const total = main.total + branch.total;
  const passedRow = binomialRow(passed);
  const failedRow = binomialRow(total - passed);
  let numerator = 0n;
  for (let k = 0; k <= branch.passed; k++)
    numerator += (passedRow[k] ?? 0n) * (failedRow[branch.total - k] ?? 0n);
  const denominator = binomialRow(total)[branch.total] ?? 0n;
  return { numerator, denominator };
}

function expectExact(main: Counts, branch: Counts): void {
  const exact = exactProbability(main, branch);
  const probability = probabilityOfDropAtLeastThisLarge(main, branch);
  expect(probability, JSON.stringify({ main, branch })).toEqual(exact);
  expect(toNumber(probability)).toBeGreaterThan(0);
  expect(toNumber(probability)).toBeLessThanOrEqual(1);
}

test("compares exact probabilities even when the report rounds them to the cutoff", () => {
  for (const denominator of [20n, 200n]) {
    const cutoff = { numerator: 1n, denominator };
    const scale = 10n ** 30n;
    const below = { numerator: scale - 1n, denominator: scale * denominator };
    const equal = { numerator: scale, denominator: scale * denominator };
    expect(toNumber(below)).toBe(toNumber(cutoff));
    expect(isBelow(below, cutoff)).toBe(true);
    expect(isBelow(equal, cutoff)).toBe(false);
  }
});

test("reports a tiny representable probability even when the denominator overflows a number", () => {
  const p = probabilityOfDropAtLeastThisLarge(
    { passed: 515, total: 515 },
    { passed: 0, total: 515 },
  );
  expect(toNumber(p)).toBeGreaterThan(0);
  expect(toNumber(p)).toBeLessThan(1e-300);
});

test("matches the exact probability on every table with up to 12 runs a side", () => {
  for (let main = 1; main <= 12; main++)
    for (let branch = 1; branch <= 12; branch++)
      for (let mainPassed = 0; mainPassed <= main; mainPassed++)
        for (let branchPassed = 0; branchPassed <= branch; branchPassed++)
          expectExact({ passed: mainPassed, total: main }, { passed: branchPassed, total: branch });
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
