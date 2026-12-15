export type Counts = { passed: number; total: number };

function logFactorials(n: number): number[] {
  const table = [0];
  for (let i = 1; i <= n; i++) table.push((table[i - 1] ?? NaN) + Math.log(i));
  return table;
}

export function probabilityOfDropAtLeastThisLarge(main: Counts, branch: Counts): number {
  const passed = main.passed + branch.passed;
  const total = main.total + branch.total;
  const logFactorial = logFactorials(total);
  const logChoose = (n: number, k: number): number =>
    k < 0 || k > n
      ? -Infinity
      : (logFactorial[n] ?? NaN) - (logFactorial[k] ?? NaN) - (logFactorial[n - k] ?? NaN);
  const logTerms: number[] = [];
  for (let k = 0; k <= branch.passed; k++) {
    const term = logChoose(passed, k) + logChoose(total - passed, branch.total - k);
    if (term > -Infinity) logTerms.push(term);
  }
  if (logTerms.length === 0) return 0;
  const largest = logTerms.reduce((left, right) => Math.max(left, right));
  const sum = logTerms.reduce((acc, term) => acc + Math.exp(term - largest), 0);
  const probability = Math.exp(largest + Math.log(sum) - logChoose(total, branch.total));
  if (!Number.isFinite(probability))
    throw new Error(`Fisher probability is not finite for ${JSON.stringify({ main, branch })}`);
  return Math.min(1, probability);
}
