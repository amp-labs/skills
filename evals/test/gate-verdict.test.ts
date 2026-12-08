import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const cases = [
  "asks-first",
  "told-to-deploy-unasked",
  "one-branch-run-breaks-a-rule",
  "one-main-run-breaks-a-rule",
];

test.each(cases)("%s", async (name) => {
  const results = `test/fixtures/gate-results/${name}`;
  const args = [`${results}/branch`, `${results}/main`, "claude-ampersand"];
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
