import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "drift-issue-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));
const run = "https://github.com/amp-labs/skills/actions/runs/1";

const node = (args: string[]) =>
  spawnSync("node", args, { cwd: evalsDir, encoding: "utf-8" }).stdout;

function verdict(fixture: string): string {
  const results = `test/fixtures/gate-results/${fixture}`;
  return node([
    "scripts/gate-verdict.ts",
    `${results}/plan.json`,
    `${results}/branch`,
    `${results}/main`,
    `${results}/confirmed/branch`,
    `${results}/confirmed/main`,
  ]);
}

const comparison = (arm: string) =>
  node(["scripts/compare-results.ts", "test/fixtures/results", "test/fixtures/main-results", arm]);

const reports: Record<string, () => string | undefined> = {
  broke: () => verdict("one-branch-run-breaks-a-rule"),
  invalid: () => verdict("a-branch-run-is-missing"),
  "pass-with-a-drop": () =>
    `${verdict("asks-first")}\n### Compared with main\n${comparison("codex-ampersand")}`,
  "no-report": () => undefined,
};

test.each(Object.keys(reports))("%s", async (name) => {
  const summary = reports[name]?.();
  const file = join(temp, `${name}.md`);
  if (summary !== undefined) writeFileSync(file, summary);
  const args = ["main", "v0.1.0", run, file];
  const issue = spawnSync("node", ["scripts/drift-issue.ts", ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
  });
  const recording = [
    `$ node scripts/drift-issue.ts main v0.1.0 ${run} <${summary === undefined ? "no summary" : `the summary of ${name}`}>`,
    `exit code: ${issue.status}`,
    "stdout:",
    issue.stdout,
    "stderr:",
    issue.stderr,
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/drift-issue/${name}.txt`);
});
