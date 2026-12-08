import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const run = (args: string[], env: Record<string, string> = {}) =>
  spawnSync("node", args, { cwd: evalsDir, encoding: "utf-8", env: { ...process.env, ...env } });

test("lists the arm's models as its results folders name them, one per line", () => {
  const listed = run(["scripts/models-of-arm.ts", "codex-no-skills"], { EVAL_EFFORT: "medium" });
  expect(listed.stdout.trim().split("\n")).toEqual([
    "gpt-6-luna?reasoningEffort=medium",
    "gpt-6.1-terra?reasoningEffort=medium",
    "gpt-6.2-sol?reasoningEffort=medium",
  ]);
});

test("EVAL_MODEL narrows an arm to that model", () => {
  const loaded = run(
    [
      "-e",
      'import("./journeys/experiments/codex-no-skills.ts").then((m) => console.log(m.default.model.join()))',
    ],
    { EVAL_MODEL: "gpt-6-luna?reasoningEffort=medium", EVAL_EFFORT: "medium" },
  );
  expect(loaded.stdout.trim()).toBe("gpt-6-luna?reasoningEffort=medium");
});

test("EVAL_MODEL rejects a model the arm's agent does not run", () => {
  const rejected = run(
    [
      "-e",
      'import("./journeys/experiments/claude-no-skills.ts").catch((e) => { console.log(e.message); })',
    ],
    { EVAL_MODEL: "gpt-6-luna" },
  );
  expect(rejected.stdout).toContain("EVAL_MODEL must be one of");
});
