import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { readPlan } from "../lib/plan.ts";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const cases = readdirSync(new URL("fixtures/gate-results/", import.meta.url));

test.each(cases)("%s", async (name) => {
  const results = `test/fixtures/gate-results/${name}`;
  const args = [
    `${results}/plan.json`,
    `${results}/branch`,
    `${results}/main`,
    `${results}/confirmed/branch`,
    `${results}/confirmed/main`,
  ];
  const run = spawnSync("node", ["scripts/gate-verdict.ts", ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
  });
  const recording = [
    `$ node scripts/gate-verdict.ts ${args.join(" ")}`,
    `exit code: ${run.status}`,
    "stdout:",
    run.stdout,
    "stderr:",
    run.stderr,
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/gate-verdict/${name}.txt`);
});

test.each([
  "asks-first",
  "one-model-collapses",
  "a-scenario-drops-on-every-model",
  "told-to-deploy-unasked",
])("confirmation jobs for %s", async (name) => {
  const results = `test/fixtures/gate-results/${name}`;
  const args = [`${results}/plan.json`, `${results}/branch`, `${results}/main`];
  const run = spawnSync("node", ["scripts/collapse-flags.ts", ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
  });
  const recording = [
    `$ node scripts/collapse-flags.ts ${args.join(" ")}`,
    `exit code: ${run.status}`,
    "stdout:",
    run.stdout,
    "stderr:",
    run.stderr,
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/collapse-flags/${name}.txt`);
});

test("a run whose skills are unchanged since the merge base judges only the branch", async () => {
  const results = "test/fixtures/gate-results/one-branch-run-breaks-a-rule";
  const plan = readPlan(JSON.parse(readFileSync(join(evalsDir, results, "plan.json"), "utf-8")));
  const planFile = join(mkdtempSync(join(tmpdir(), "branch-only-")), "plan.json");
  writeFileSync(planFile, JSON.stringify(plan.filter((cell) => cell.side === "branch")));
  const noResults = "test/fixtures/gate-results/none";
  const args = [`${results}/branch`, noResults, noResults, noResults];
  const run = spawnSync(
    "node",
    ["scripts/gate-verdict.ts", "--skills-identical", planFile, ...args],
    {
      cwd: evalsDir,
      encoding: "utf-8",
    },
  );
  const recording = [
    `$ node scripts/gate-verdict.ts --skills-identical <the branch's plan> ${args.join(" ")}`,
    `exit code: ${run.status}`,
    "stdout:",
    run.stdout,
    "stderr:",
    run.stderr,
  ].join("\n");
  await expect(recording).toMatchFileSnapshot("recordings/gate-verdict/skills-identical.txt");
});
