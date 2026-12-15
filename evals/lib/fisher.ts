export type Counts = { passed: number; total: number };

function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  let value = 0;
  for (let i = 1; i <= Math.min(k, n - k); i++) value += Math.log(n - i + 1) - Math.log(i);
  return value;
}

export function probabilityOfDropAtLeastThisLarge(main: Counts, branch: Counts): number {
  const passed = main.passed + branch.passed;
  const total = main.total + branch.total;
  const logTerms: number[] = [];
  for (let k = 0; k <= branch.passed; k++) {
    const term = logChoose(passed, k) + logChoose(total - passed, branch.total - k);
    if (term > -Infinity) logTerms.push(term);
  }
  if (logTerms.length === 0) return 0;
  const largest = Math.max(...logTerms);
  const sum = logTerms.reduce((acc, term) => acc + Math.exp(term - largest), 0);
  const probability = Math.exp(largest + Math.log(sum) - logChoose(total, branch.total));
  if (!Number.isFinite(probability))
    throw new Error(`Fisher probability is not finite for ${JSON.stringify({ main, branch })}`);
  return Math.min(1, probability);
}
