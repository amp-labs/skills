import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { readPlan } from "../lib/plan.ts";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

function record(script: string, ...args: string[]): string {
  const run = spawnSync("node", [`scripts/${script}.ts`, ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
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
