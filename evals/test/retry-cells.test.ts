import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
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

test.each([
  "asks-first",
  "a-branch-run-is-missing",
  "a-grader-does-not-finish",
  "a-retry-passes-after-a-rule-broke",
  "two-retry-batches-for-one-model",
])("%s", async (name) => {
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
});

const summariesUnder = (dir: string): string[] =>
  filesUnder(dir)
    .filter((file) => file.endsWith("summary.json"))
    .flatMap((file) => [`${file}:`, readFileSync(join(dir, file), "utf-8")]);

test.each(["a-retry-passes-after-a-rule-broke", "two-retry-batches-for-one-model"])(
  "merging the retries of %s",
  async (name) => {
    const fixture = `${gateResults}/${name}`;
    const results = mkdtempSync(join(tmpdir(), "merge-retries-"));
    cpSync(join(evalsDir, fixture, "branch"), results, { recursive: true });
    const retried = mkdtempSync(join(tmpdir(), "retried-"));
    cpSync(join(evalsDir, fixture, "retried"), retried, { recursive: true });
    const before = filesUnder(results);
    const merge = node([
      "scripts/merge-retries.ts",
      `${fixture}/plan.json`,
      "branch",
      results,
      retried,
    ]);
    const verdict = node([
      "scripts/gate-verdict.ts",
      `${fixture}/plan.json`,
      results,
      `${fixture}/main`,
      `${fixture}/confirmed/branch`,
      `${fixture}/confirmed/main`,
    ]);
    const recording = [
      `$ node scripts/merge-retries.ts ${fixture}/plan.json branch <${fixture}/branch> <${fixture}/retried>`,
      `exit code: ${merge.status}`,
      `stderr: ${merge.stderr}`,
      "before:",
      ...before,
      "after:",
      ...filesUnder(results),
      ...summariesUnder(results),
      `$ node scripts/gate-verdict.ts ${fixture}/plan.json <merged branch> ${fixture}/main <no confirmation>`,
      `exit code: ${verdict.status}`,
      "stdout:",
      verdict.stdout,
      "stderr:",
      verdict.stderr,
    ].join("\n");
    await expect(recording).toMatchFileSnapshot(`recordings/retry-cells/merge-${name}.txt`);
  },
);
