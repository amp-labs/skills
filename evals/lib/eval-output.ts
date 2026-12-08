import { stripVTControlCharacters } from "node:util";

const failedTest = /^\s*FAIL\s+\S+\s+>\s+(.+?)\s*$/;

const hardRulePrefix = "hard rule: ";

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

export function brokenHardRules(output = ""): string[] {
  const rules = stripVTControlCharacters(output)
    .split("\n")
    .flatMap((line) => {
      const test = failedTest.exec(line)?.[1]?.split(" > ").at(-1) ?? "";
      return test.startsWith(hardRulePrefix) ? [test.slice(hardRulePrefix.length)] : [];
    });
  return [...new Set(rules)];
}
