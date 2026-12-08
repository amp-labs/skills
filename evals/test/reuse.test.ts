import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import type { PlannedCell, Side } from "../lib/plan.ts";
import { newestReusable, rerunKey, type StageOneInputs, stageOneKey } from "../lib/reuse.ts";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const skillsDir = fileURLToPath(new URL("../../skills/", import.meta.url));

function recorded(command: string, args: string[], env: Record<string, string> = {}): string {
  const run = spawnSync("node", [command, ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
    env: { ...process.env, ...env },
  });
  return [
    `$ node ${command} ${args.join(" ")}`,
    `exit code: ${run.status}`,
    "stdout:",
    run.stdout,
    "stderr:",
    run.stderr,
  ].join("\n");
}

const base: StageOneInputs = {
  side: "main",
  arm: "claude-ampersand",
  agentCli: "claude-code@2.1.0",
  skills: "skills-hash",
  harness: "harness-hashes",
  effort: "medium",
  cells: [
    { model: "claude-opus-5-5", scenario: "deploy-integration", runs: 3 },
    { model: "claude-haiku-5-5", scenario: "deploy-integration", runs: 3 },
  ],
};

test("every input of a first stage changes its key, and the order of its cells does not", async () => {
  const variants: [string, StageOneInputs][] = [
    ["the same inputs", { ...base }],
    ["cells in another order", { ...base, cells: [...base.cells].reverse() }],
    ["the other side", { ...base, side: "branch" }],
    ["another arm", { ...base, arm: "codex-ampersand" }],
    ["another agent CLI version", { ...base, agentCli: "claude-code@2.1.1" }],
    ["other skills", { ...base, skills: "other-skills-hash" }],
    ["another harness", { ...base, harness: "other-harness-hashes" }],
    ["another effort", { ...base, effort: "high" }],
    ["one model fewer", { ...base, cells: base.cells.slice(0, 1) }],
    [
      "another scenario",
      { ...base, cells: base.cells.map((cell) => ({ ...cell, scenario: "write-only" })) },
    ],
    ["more runs", { ...base, cells: base.cells.map((cell) => ({ ...cell, runs: 6 })) }],
  ];
  const key = stageOneKey(base);
  const lines = variants.map(
    ([name, inputs]) => `${name}: ${stageOneKey(inputs) === key ? "same key" : "another key"}`,
  );
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/reuse/key-inputs.txt");
});

test("the key follows the content of the skills an arm installs", async () => {
  const temp = mkdtempSync(join(tmpdir(), "reuse-skills-"));
  try {
    const plan = join(temp, "plan.json");
    const arms = ["claude-ampersand", "claude-no-skills"];
    writeFileSync(
      plan,
      JSON.stringify(
        arms.map((arm) => ({
          side: "main",
          arm,
          model: "claude-haiku-5-5",
          scenario: "deploy-integration",
          runs: 3,
        })),
      ),
    );
    const copy = join(temp, "skills");
    cpSync(skillsDir, copy, { recursive: true });
    const env = {
      HARNESS: "harness-hashes",
      EVAL_EFFORT: "medium",
      AGENT_CLIS: JSON.stringify({ "claude-code": "2.1.0", codex: "0.9.0" }),
    };
    const keysOf = (root: string): Map<string, string> => {
      const run = spawnSync("node", ["scripts/stage-one-keys.ts", plan, "main", ...arms], {
        cwd: evalsDir,
        encoding: "utf-8",
        env: { ...process.env, ...env, EVAL_SKILLS_ROOT: root },
      });
      const keys: unknown = JSON.parse(run.stdout);
      return new Map(
        (Array.isArray(keys) ? keys : []).flatMap((entry: unknown) =>
          typeof entry === "object" &&
          entry !== null &&
          "arm" in entry &&
          "key" in entry &&
          typeof entry.arm === "string" &&
          typeof entry.key === "string"
            ? [[entry.arm, entry.key]]
            : [],
        ),
      );
    };
    const original = keysOf(skillsDir);
    const copied = keysOf(copy);
    appendFileSync(join(copy, "ampersand", "SKILL.md"), "\nOne more line.\n");
    const edited = keysOf(copy);
    const same = (a: Map<string, string>, b: Map<string, string>, arm: string): string =>
      a.get(arm) !== undefined && a.get(arm) === b.get(arm) ? "same key" : "another key";
    const lines = arms.map(
      (arm) =>
        `${arm}: the same skills in another folder, ${same(original, copied, arm)}; skills/ampersand/SKILL.md edited, ${same(copied, edited, arm)}`,
    );
    const noVersion = recorded("scripts/stage-one-keys.ts", [plan, "main", "claude-ampersand"], {
      ...env,
      AGENT_CLIS: "{}",
    }).replaceAll(temp, "<temp>");
    await expect(`${[...lines, "", noVersion].join("\n")}\n`).toMatchFileSnapshot(
      "recordings/reuse/skills.txt",
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("only a first stage from this repository in the last 24 hours that has not expired is reused", async () => {
  const listing: unknown = JSON.parse(
    readFileSync(new URL("fixtures/reuse/artifacts.json", import.meta.url), "utf-8"),
  );
  const lines = ["2026-12-09T12:00:00Z", "2026-12-10T12:00:00Z", "2026-12-11T12:00:00Z"].map(
    (now) => `at ${now}: ${JSON.stringify(newestReusable(listing, new Date(now)) ?? null)}`,
  );
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/reuse/newest.txt");
});

test("the report names each reused side and rerun and the run it came from", async () => {
  const runs = "https://github.com/amp-labs/skills/actions/runs";
  const recording = [
    recorded("scripts/reused-sides.ts", ["test/fixtures/reuse/reused.json", runs]),
    recorded("scripts/reused-sides.ts", [
      "test/fixtures/reuse/reused.json",
      runs,
      "test/fixtures/reuse/reused-reruns.json",
    ]),
  ].join("\n");
  await expect(recording).toMatchFileSnapshot("recordings/reuse/reused-sides.txt");
});

const sides: Side[] = ["branch", "main"];
const rerunCells: PlannedCell[] = sides.flatMap((side) =>
  ["add-install-ui", "deploy-integration"].map((scenario) => ({
    side,
    arm: "codex-ampersand",
    model: "gpt-6.1-terra",
    scenario,
    runs: 6,
  })),
);

test("a rerun's key follows both sides' first-run keys and the reruns planned", async () => {
  const stageOne = { branch: "branch-key", main: "main-key" };
  const variants: [string, Record<Side, string>, PlannedCell[]][] = [
    ["the same inputs", stageOne, rerunCells],
    ["cells in another order", stageOne, [...rerunCells].reverse()],
    ["another branch first-run key", { ...stageOne, branch: "other" }, rerunCells],
    ["another main first-run key", { ...stageOne, main: "other" }, rerunCells],
    ["the sides' keys swapped", { branch: "main-key", main: "branch-key" }, rerunCells],
    [
      "one scenario fewer",
      stageOne,
      rerunCells.filter((cell) => cell.scenario !== "add-install-ui"),
    ],
    ["more runs", stageOne, rerunCells.map((cell) => ({ ...cell, runs: 12 }))],
  ];
  const key = rerunKey(stageOne, rerunCells);
  const lines = variants.map(
    ([name, keys, cells]) =>
      `${name}: ${rerunKey(keys, cells) === key ? "same key" : "another key"}`,
  );
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/reuse/rerun-key.txt");
});

test("a rerun job has a key only when both sides' first runs have one", async () => {
  const temp = mkdtempSync(join(tmpdir(), "rerun-keys-"));
  try {
    const keys: unknown = JSON.parse(
      readFileSync(new URL("fixtures/reuse/keys.json", import.meta.url), "utf-8"),
    );
    const branchOnly = join(temp, "branch-only.json");
    writeFileSync(
      branchOnly,
      JSON.stringify(
        (Array.isArray(keys) ? keys : []).filter(
          (entry: unknown) =>
            typeof entry === "object" &&
            entry !== null &&
            "side" in entry &&
            entry.side === "branch",
        ),
      ),
    );
    const results = "test/fixtures/gate-results/an-arm-drops-a-little-then-again";
    const jobs = (keysFile: string): string => {
      const run = spawnSync(
        "node",
        [
          "scripts/plan-reruns.ts",
          `${results}/plan.json`,
          `${results}/branch`,
          `${results}/main`,
          keysFile,
        ],
        { cwd: evalsDir, encoding: "utf-8" },
      );
      const matrix: unknown = JSON.parse(run.stdout);
      return (Array.isArray(matrix) ? matrix : [])
        .map((job: unknown) =>
          typeof job === "object" && job !== null && "artifact" in job && "key" in job
            ? `${String(job.artifact)}: ${job.key === "" ? "no key" : `key ${String(job.key)}`}`
            : "",
        )
        .join("\n");
    };
    const lines = [
      "both sides have first-run keys:",
      jobs("test/fixtures/reuse/keys.json"),
      "only the branch has one:",
      jobs(branchOnly),
    ];
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/reuse/rerun-jobs.txt");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test.each(["asks-first", "a-branch-run-is-missing", "a-grader-does-not-finish"])(
  "a first stage is cached only when every planned run is usable: %s",
  async (name) => {
    const results = `test/fixtures/gate-results/${name}`;
    await expect(
      recorded("scripts/all-usable.ts", [
        `${results}/plan.json`,
        "branch",
        "claude-ampersand",
        `${results}/branch`,
      ]),
    ).toMatchFileSnapshot(`recordings/reuse/all-usable-${name}.txt`);
  },
);

test("an arm is compared with main only when the skills it installs differ", async () => {
  const temp = mkdtempSync(join(tmpdir(), "arm-skills-"));
  try {
    const copy = join(temp, "skills");
    cpSync(skillsDir, copy, { recursive: true });
    appendFileSync(join(copy, "ampersand", "SKILL.md"), "\nOne more line.\n");
    const arms = ["claude-ampersand", "claude-no-skills", "codex-ampersand"];
    const skillsOf = (root: string) =>
      spawnSync("node", ["scripts/arm-skills.ts", ...arms], {
        cwd: evalsDir,
        encoding: "utf-8",
        env: { ...process.env, EVAL_SKILLS_ROOT: root },
      }).stdout;
    const branch: unknown = JSON.parse(skillsOf(copy));
    const main: unknown = JSON.parse(skillsOf(skillsDir));
    const lines = arms.map((arm, index) => {
      const same =
        Array.isArray(branch) &&
        Array.isArray(main) &&
        JSON.stringify(branch[index]) === JSON.stringify(main[index]);
      return `${arm}: ${same ? "identical, main does not run it" : "differs, compared with main"}`;
    });
    await expect(
      `skills/ampersand/SKILL.md edited on the branch\n${lines.join("\n")}\n`,
    ).toMatchFileSnapshot("recordings/reuse/arm-skills.txt");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
