export type Counts = { passed: number; total: number };

export type Probability = { numerator: bigint; denominator: bigint };

function choose(n: number, k: number): bigint {
  let value = 1n;
  const terms = Math.min(k, n - k);
  for (let i = 0; i < terms; i++) value = (value * BigInt(n - i)) / BigInt(i + 1);
  return value;
}

export function probabilityOfDropAtLeastThisLarge(main: Counts, branch: Counts): Probability {
  const passed = main.passed + branch.passed;
  const failed = main.total + branch.total - passed;
  const first = Math.max(0, branch.total - failed);
  let passing = choose(passed, first);
  let failing = choose(failed, branch.total - first);
  let numerator = 0n;
  for (let k = first; k <= branch.passed; k++) {
    numerator += passing * failing;
    passing = (passing * BigInt(passed - k)) / BigInt(k + 1);
    failing = (failing * BigInt(branch.total - k)) / BigInt(failed - branch.total + k + 1);
  }
  return { numerator, denominator: choose(passed + failed, branch.total) };
}

export const isBelow = (probability: Probability, cutoff: Probability): boolean =>
  probability.numerator * cutoff.denominator < cutoff.numerator * probability.denominator;

const bits = (value: bigint): number => value.toString(2).length;

export function toNumber({ numerator, denominator }: Probability): number {
  const exponent = Math.min(1022, bits(denominator) - bits(numerator));
  const mantissa = Number((numerator << BigInt(exponent + 64)) / denominator) / 2 ** 64;
  return mantissa * 2 ** -exponent;
}
