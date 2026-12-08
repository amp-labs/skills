export type Counts = { passed: number; total: number };

export function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let value = 1;
  for (let i = 1; i <= k; i++) value = (value * (n - k + i)) / i;
  return value;
}

export function probabilityOfDropAtLeastThisLarge(main: Counts, branch: Counts): number {
  const passed = main.passed + branch.passed;
  const total = main.total + branch.total;
  let probability = 0;
  for (let k = 0; k <= branch.passed; k++)
    probability += choose(passed, k) * choose(total - passed, branch.total - k);
  return probability / choose(total, branch.total);
}
