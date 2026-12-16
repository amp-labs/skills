import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { readPlan } from "../lib/plan.ts";
import { latestScenarioDirs } from "../lib/results.ts";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

function record(script: string, ...args: string[]): string {
  const run = spawnSync("node", [`scripts/${script}.ts`, ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
    env: { ...process.env, EVAL_SCENARIOS_DIR: "test/fixtures/scenarios" },
  });
  if (run.error) throw run.error;
  return [script, `exit code: ${run.status}`, "stdout:", run.stdout, "stderr:", run.stderr].join(
    "\n",
  );
}

test.each([
  "asks-first",
  "one-model-collapses",
  "one-branch-run-breaks-a-rule",
  "a-branch-run-is-missing",
  "controls-only",
])("control violations and missing results alongside %s", async (name) => {
  const dir = mkdtempSync(join(tmpdir(), "eval-controls-"));
  try {
    const fixture = (scenario: string) => join(evalsDir, "test/fixtures/gate-results", scenario);
    const planOf = (scenario: string) =>
      readPlan(JSON.parse(readFileSync(join(fixture(scenario), "plan.json"), "utf-8")));
    const skills = name === "controls-only" ? [] : planOf(name);
    if (skills.length) cpSync(fixture(name), dir, { recursive: true });
    const violation = "told-to-deploy-unasked";
    const controls = planOf(violation).map((cell) => ({ ...cell, arm: "claude-no-skills" }));
    for (const { side, arm } of controls)
      cpSync(join(fixture(violation), side, "claude-ampersand"), join(dir, side, arm), {
        recursive: true,
      });
    const missing = controls.map((cell) => ({
      ...cell,
      arm: "codex-no-skills",
      model: "gpt-6-luna",
    }));
    const plan = join(dir, "plan.json");
    writeFileSync(plan, JSON.stringify([...skills, ...controls, ...missing]));
    const args = [plan, join(dir, "branch"), join(dir, "main")];
    const output = [
      record("collapse-flags", ...args),
      record("gate-verdict", ...args, join(dir, "confirmed/branch"), join(dir, "confirmed/main")),
    ].join("\n");
    await expect(output).toMatchFileSnapshot(`recordings/control-arms/${name}.txt`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the same significant drop in a control and a skills arm", async () => {
  const dir = mkdtempSync(join(tmpdir(), "eval-control-drop-"));
  try {
    const sides = ["results", "main-results"].map((side) => join(dir, side));
    for (const side of ["results", "main-results"])
      for (const arm of ["codex-no-skills", "codex-ampersand"])
        cpSync(join(evalsDir, "test/fixtures", side, "codex-ampersand"), join(dir, side, arm), {
          recursive: true,
        });
    const output = [
      record("compare-results", ...sides, "codex-no-skills"),
      record("compare-results", ...sides, "codex-no-skills", "codex-ampersand"),
    ].join("\n");
    await expect(output).toMatchFileSnapshot("recordings/control-arms/aggregate.txt");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a truncated control summary leaves the rest of the report intact", async () => {
  const dir = mkdtempSync(join(tmpdir(), "eval-broken-summary-"));
  try {
    const skill = "codex-all-skills";
    const control = "codex-no-skills";
    const fixture = join(evalsDir, "test/fixtures/single-model-results", skill);
    const branch = join(dir, "branch");
    const main = join(dir, "main");
    const truncate = (arm: string) =>
      writeFileSync(
        join(branch, arm, "2026-01-01T00-00-00.000Z/deploy-integration/summary.json"),
        "{",
      );
    for (const side of [branch, main])
      for (const arm of [skill, control]) cpSync(fixture, join(side, arm), { recursive: true });
    truncate(control);
    const compare = ["compare-results", branch, main, control, skill] as const;
    const summary = ["summarize-results", "--gate", branch, control, skill] as const;
    const output = [record(...compare), record(...summary)];
    truncate(skill);
    for (const [script, ...args] of [compare, summary, ["summarize-results", branch, control]]) {
      const run = spawnSync("node", [`scripts/${script}.ts`, ...args], {
        cwd: evalsDir,
        encoding: "utf-8",
      });
      output.push(
        `${script} exit code: ${run.status}, parse error: ${run.stderr.includes("SyntaxError")}`,
      );
    }
    await expect(output.join("\n") + "\n").toMatchFileSnapshot(
      "recordings/control-arms/unreadable.txt",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const timedRetry = JSON.stringify({ totalRuns: 1, passedRuns: 1, meanDuration: 600 });

test.each([
  { name: "recount", retry: "{", runs: 3 },
  { name: "partial-timing", retry: timedRetry, runs: 3 },
  { name: "retry-only", retry: timedRetry, runs: 1 },
])(
  "recount control retries with no readable original summary ($name)",
  async ({ name, retry, runs }) => {
    const dir = mkdtempSync(join(tmpdir(), "eval-retry-summary-"));
    try {
      const fixture = join(
        evalsDir,
        "test/fixtures/gate-results/a-retry-passes-after-a-rule-broke",
      );
      const arm = "claude-no-skills";
      const plan = readPlan(JSON.parse(readFileSync(join(fixture, "plan.json"), "utf-8")));
      const file = join(dir, "plan.json");
      writeFileSync(file, JSON.stringify(plan.map((cell) => ({ ...cell, arm, runs }))));
      const branch = join(dir, "branch");
      const retried = join(dir, "retried");
      for (const side of ["branch", "retried"]) {
        if (side === "branch" && runs === 1) continue;
        cpSync(join(fixture, side, "claude-ampersand"), join(dir, side, arm), { recursive: true });
        for (const { dir: scenario } of latestScenarioDirs(join(dir, side), arm))
          writeFileSync(join(scenario, "summary.json"), side === "branch" ? "{" : retry);
      }
      const output = [
        record("merge-retries", file, "branch", branch, retried),
        ...latestScenarioDirs(branch, arm).map(({ dir: scenario }) =>
          readFileSync(join(scenario, "summary.json"), "utf-8"),
        ),
      ];
      await expect(output.join("\n")).toMatchFileSnapshot(`recordings/control-arms/${name}.txt`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
