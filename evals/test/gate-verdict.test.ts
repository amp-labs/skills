import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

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

test("a run whose skills are identical on both sides says so", async () => {
  const results = "test/fixtures/gate-results/asks-first";
  const args = [
    "--skills-identical",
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
  await expect(recording).toMatchFileSnapshot("recordings/gate-verdict/skills-identical.txt");
});
