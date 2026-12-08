import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const arms = readdirSync(join(evalsDir, "journeys", "experiments"))
  .map((file) => file.replace(/\.ts$/, ""))
  .sort();

function skillsRoot(skills: string[]): string {
  const root = mkdtempSync(join(tmpdir(), "main-skills-"));
  for (const skill of skills) mkdirSync(join(root, skill));
  return root;
}

function plan(side: string, skills: string | undefined): string {
  const run = spawnSync("node", ["scripts/plan-cells.ts", side, ...arms], {
    cwd: evalsDir,
    encoding: "utf-8",
    env: {
      ...process.env,
      EVAL_MODELS: "claude-opus-5-5 gpt-6-luna",
      EVAL_SCENARIOS: "add-install-ui",
      EVAL_EFFORT: "medium",
      EVAL_SKILLS_ROOT: skills ?? "",
    },
  });
  return [`exit code: ${run.status}`, `stderr: ${run.stderr}`, run.stdout].join("\n");
}

test("both sides plan the same arms, each from its own skills, and a branch must have its arms' skills", async () => {
  const recording = [
    "$ EVAL_MODELS='claude-opus-5-5 gpt-6-luna' EVAL_SCENARIOS=add-install-ui node scripts/plan-cells.ts branch <every arm>",
    plan("branch", undefined),
    "$ EVAL_SKILLS_ROOT=<main's skills: ampersand> node scripts/plan-cells.ts main <every arm>",
    plan("main", skillsRoot(["ampersand"])),
    "$ EVAL_SKILLS_ROOT=<main's skills: none> node scripts/plan-cells.ts main <every arm>",
    plan("main", skillsRoot([])),
    "$ EVAL_SKILLS_ROOT=<this branch's skills: none> node scripts/plan-cells.ts branch <every arm>",
    plan("branch", skillsRoot([])),
  ].join("\n");
  await expect(recording).toMatchFileSnapshot("recordings/plan-cells.txt");
});
