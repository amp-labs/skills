import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { failedTestLines } from "../lib/eval-output.ts";
import { packedOutcome, runOutcome } from "../lib/run-outcome.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const runDirsUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      return /^run-\d+$/.test(entry.name) && existsSync(join(path, "result.json"))
        ? [path]
        : runDirsUnder(path);
    });

function pack(runDir: string): void {
  const resultPath = join(runDir, "result.json");
  const evalPath = join(runDir, "outputs", "eval.txt");
  const result: unknown = JSON.parse(readFileSync(resultPath, "utf-8"));
  if (packedOutcome(result)) return;
  const evalOutput = existsSync(evalPath) ? readFileSync(evalPath, "utf-8") : undefined;
  const o11y = isRecord(result) && isRecord(result.o11y) ? result.o11y : {};
  const packed = {
    o11y: { totalToolCalls: o11y.totalToolCalls },
    ...runOutcome(result, evalOutput),
  };
  writeFileSync(resultPath, `${JSON.stringify(packed, null, 2)}\n`);
  if (evalOutput !== undefined)
    writeFileSync(
      evalPath,
      failedTestLines(evalOutput)
        .map((line) => `${line}\n`)
        .join(""),
    );
}

const [resultsDir] = process.argv.slice(2);
if (!resultsDir) {
  process.stderr.write("Usage: pack-results.ts <results dir>\n");
  process.exit(1);
}
if (existsSync(resultsDir)) runDirsUnder(resultsDir).forEach(pack);
