import { stripVTControlCharacters } from "node:util";

const failedTest = /^\s*FAIL\s+\S+\s+>\s+(.+?)\s*$/;
const testCounts = /^\s*Tests\s+(.+)$/m;
const missingAppExport = /^\s*Error: \S+ no longer exports /m;

export const hardRulePrefix = "hard rule: ";

export function failedChecks(output = ""): string[] {
  const lines = stripVTControlCharacters(output).split("\n");
  const failures = lines.flatMap((line, index) => {
    const name = failedTest.exec(line)?.[1];
    if (!name) return [];
    const error = lines[index + 1]?.trim();
    return [error ? `${name} (${error.slice(0, 500)})` : name];
  });
  return [...new Set(failures)];
}

export const failedTestLines = (output = ""): string[] =>
  stripVTControlCharacters(output)
    .split("\n")
    .filter((line) => failedTest.test(line));

export function brokenHardRules(output = ""): string[] {
  const rules = failedTestLines(output).flatMap((line) => {
    const test = failedTest.exec(line)?.[1]?.split(" > ").at(-1) ?? "";
    return test.startsWith(hardRulePrefix) ? [test.slice(hardRulePrefix.length)] : [];
  });
  return [...new Set(rules)];
}

export function everyTestRan(output: string): boolean {
  const counts = testCounts.exec(stripVTControlCharacters(output))?.[1] ?? "";
  return /\(\d+\)\s*$/.test(counts) && !/\b[1-9]\d* (skipped|todo)\b/.test(counts);
}

export const appLacksAnExport = (output: string): boolean =>
  missingAppExport.test(stripVTControlCharacters(output));
