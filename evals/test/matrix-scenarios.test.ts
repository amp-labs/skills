import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { parseCombination } from "../lib/matrix.ts";
import {
  checksFor,
  expectationOf,
  matrixFiles,
  matrixScenarios,
  matrixScenariosDir,
  prompt,
  scenarioFiles,
} from "../lib/matrix-scenarios.ts";
import { runEvalInWorkspace } from "./scenario-runner.ts";

const fixturesDir = fileURLToPath(new URL("fixtures/matrix-runs/", import.meta.url));
const recordedRunId = "1a2b3c4d";

const filesUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((entry) => {
        const path = join(dir, entry);
        return statSync(path).isDirectory() ? filesUnder(path) : [path];
      })
    : [];

const textsUnder = (dir: string): Record<string, string> =>
  Object.fromEntries(
    filesUnder(dir).map((path): [string, string] => [
      relative(dir, path),
      readFileSync(path, "utf-8"),
    ]),
  );

test("the committed matrix scenarios are what the generator writes", () => {
  const committed = textsUnder(matrixScenariosDir);
  const generated = matrixFiles();
  const stale = [...new Set([...Object.keys(committed), ...Object.keys(generated)])].filter(
    (path) => committed[path] !== generated[path],
  );
  expect(stale, "run node scripts/generate-matrix.ts").toEqual([]);
});

test("records what each matrix scenario asks and checks", async () => {
  const recording = matrixScenarios()
    .map(({ name, combination }) =>
      [
        `## ${name}`,
        "",
        `expect: ${expectationOf(combination)}`,
        "",
        prompt(combination).trim(),
        "",
        ...checksFor(combination).map(([check]) => `- ${check}`),
        "",
      ].join("\n"),
    )
    .join("\n");
  await expect(recording).toMatchFileSnapshot("recordings/matrix/scenarios.txt");
});

const recordedRuns = readdirSync(fixturesDir);

test.each(recordedRuns)(
  "%s",
  async (name) => {
    const fixture = join(fixturesDir, name);
    const combination = parseCombination(
      JSON.parse(readFileSync(join(fixture, "combination.json"), "utf-8")),
    );
    const scenario = Object.fromEntries(
      Object.entries(scenarioFiles(combination))
        .filter(([path]) => path !== "PROMPT.md" && path !== "PREDEPLOY")
        .map(([path, content]): [string, string] => [
          path,
          path.endsWith("amp.yaml") ? content.replaceAll("{{run}}", recordedRunId) : content,
        ]),
    );
    const agentChanges = textsUnder(join(fixture, "files"));
    const verdicts = runEvalInWorkspace(
      { ...scenario, ...agentChanges },
      readFileSync(join(fixture, "results.json"), "utf-8"),
    );
    const recording = [
      prompt(combination).trim(),
      "",
      `changed: ${Object.keys(agentChanges).join(", ") || "nothing"}`,
      "",
      ...verdicts,
      "",
    ].join("\n");
    await expect(recording).toMatchFileSnapshot(`recordings/matrix-runs/${name}.txt`);
  },
  60_000,
);
