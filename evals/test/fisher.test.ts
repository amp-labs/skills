import { expect, test } from "vite-plus/test";
import { probabilityOfDropAtLeastThisLarge } from "../lib/fisher.ts";

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let value = 1;
  for (let i = 1; i <= k; i++) value = (value * (n - k + i)) / i;
  return value;
}

function directSum(main: { passed: number; total: number }, branch: typeof main): number {
  const passed = main.passed + branch.passed;
  const total = main.total + branch.total;
  let probability = 0;
  for (let k = 0; k <= branch.passed; k++)
    probability += choose(passed, k) * choose(total - passed, branch.total - k);
  return probability / choose(total, branch.total);
}

test("matches the direct hypergeometric sum on every table with up to 12 runs a side", () => {
  for (let total = 1; total <= 12; total++)
    for (let mainPassed = 0; mainPassed <= total; mainPassed++)
      for (let branchPassed = 0; branchPassed <= total; branchPassed++) {
        const main = { passed: mainPassed, total };
        const branch = { passed: branchPassed, total };
        expect(probabilityOfDropAtLeastThisLarge(main, branch)).toBeCloseTo(
          directSum(main, branch),
          12,
        );
      }
});

test("stays a finite probability at thousands of runs a side", () => {
  for (const total of [540, 2000, 10000])
    for (const rate of [0.5, 0.85, 1]) {
      const passed = Math.round(total * rate);
      const probability = probabilityOfDropAtLeastThisLarge(
        { passed, total },
        { passed: Math.max(0, passed - Math.round(total * 0.02)), total },
      );
      expect(Number.isFinite(probability)).toBe(true);
      expect(probability).toBeGreaterThanOrEqual(0);
      expect(probability).toBeLessThanOrEqual(1);
    }
});
