import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const gateResults = "test/fixtures/gate-results";

const node = (args: string[]) => spawnSync("node", args, { cwd: evalsDir, encoding: "utf-8" });

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();

test.each(["asks-first", "a-branch-run-is-missing", "a-grader-does-not-finish"])(
  "%s",
  async (name) => {
    const results = `${gateResults}/${name}`;
    const args = [`${results}/plan.json`, `${results}/branch`, `${results}/main`];
    const run = node(["scripts/retry-cells.ts", ...args]);
    const recording = [
      `$ node scripts/retry-cells.ts ${args.join(" ")}`,
      `exit code: ${run.status}`,
      "stdout:",
      run.stdout,
      "stderr:",
      run.stderr,
    ].join("\n");
    await expect(recording).toMatchFileSnapshot(`recordings/retry-cells/${name}.txt`);
  },
);

test("a retried scenario replaces the first attempt's", async () => {
  const results = mkdtempSync(join(tmpdir(), "merge-retries-"));
  cpSync(join(evalsDir, gateResults, "a-branch-run-is-missing", "branch"), results, {
    recursive: true,
  });
  const retried = mkdtempSync(join(tmpdir(), "retried-"));
  cpSync(join(evalsDir, gateResults, "asks-first", "main"), retried, { recursive: true });
  const before = filesUnder(results);
  const run = node(["scripts/merge-retries.ts", results, retried]);
  const recording = [
    `$ node scripts/merge-retries.ts <a-branch-run-is-missing/branch> ${gateResults}/asks-first/main`,
    `exit code: ${run.status}`,
    `stderr: ${run.stderr}`,
    "before:",
    ...before,
    "after:",
    ...filesUnder(results),
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot("recordings/retry-cells/merge.txt");
});
