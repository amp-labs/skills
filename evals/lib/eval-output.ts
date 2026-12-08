import { stripVTControlCharacters } from "node:util";

const failedTest = /^\s*FAIL\s+\S+\s+>\s+(.+?)\s*$/;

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
