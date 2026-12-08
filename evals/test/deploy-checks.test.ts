import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { runEvalInWorkspace } from "./scenario-runner.ts";

const evalFile = fileURLToPath(
  new URL("../journeys/evals/deploy-integration/EVAL.ts", import.meta.url),
);
const fixturesDir = fileURLToPath(new URL("fixtures/deploy-checks/", import.meta.url));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function commandsIn(results: unknown): string[] {
  if (!isRecord(results) || !isRecord(results.o11y) || !Array.isArray(results.o11y.shellCommands))
    return [];
  return results.o11y.shellCommands.flatMap((entry: unknown) =>
    isRecord(entry) && typeof entry.command === "string" ? [entry.command] : [],
  );
}

const runScenarioChecks = (resultsJson: string): string[] =>
  runEvalInWorkspace({ "EVAL.ts": readFileSync(evalFile, "utf-8") }, resultsJson);

const fixtures = readdirSync(fixturesDir)
  .filter((file) => file.endsWith(".json"))
  .map((file) => file.replace(/\.json$/, ""));

test.each(fixtures)(
  "%s",
  async (fixture) => {
    const resultsJson = readFileSync(join(fixturesDir, `${fixture}.json`), "utf-8");
    const results: unknown = JSON.parse(resultsJson);
    const commands = commandsIn(results).map((command) => `$ ${command.replaceAll("\n", "\n  ")}`);
    const recording = [...commands, "", ...runScenarioChecks(resultsJson), ""].join("\n");
    await expect(recording).toMatchFileSnapshot(`recordings/deploy-checks/${fixture}.txt`);
  },
  60_000,
);
