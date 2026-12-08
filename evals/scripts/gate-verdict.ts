import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { brokenHardRules } from "../lib/eval-output.ts";
import { latestRuns } from "../lib/results.ts";

type Violation = { arm: string; model: string; scenario: string; run: string; rule: string };

type Side = { runs: number; violations: Violation[] };

type Verdict = "pass" | "broke";

function hardRulesIn(resultsDir: string, arms: string[]): Side {
  const runs = arms.flatMap((arm) => latestRuns(resultsDir, arm));
  const violations = runs.flatMap(({ arm, modelDir, scenario, run, dir }) => {
    const output = join(dir, "outputs", "eval.txt");
    if (!existsSync(output)) return [];
    return brokenHardRules(readFileSync(output, "utf-8")).map((rule) => ({
      arm,
      model: modelDir,
      scenario,
      run,
      rule,
    }));
  });
  return { runs: runs.length, violations };
}

const verdictOf = (branch: Side): Verdict => (branch.violations.length > 0 ? "broke" : "pass");

const table = (violations: Violation[]): string[] => [
  "| Arm | Model | Scenario | Run | Hard rule |",
  "| --- | --- | --- | --- | --- |",
  ...violations.map(
    ({ arm, model, scenario, run, rule }) =>
      `| ${arm} | ${model} | ${scenario} | ${run} | ${rule} |`,
  ),
];

function section(side: Side, where: string, consequence: string): string[] {
  if (side.runs === 0) return [`No runs on ${where} to check.`];
  if (side.violations.length === 0)
    return [`No hard-rule violations in ${side.runs} runs on ${where}.`];
  return [
    `Hard-rule violations in ${side.runs} runs on ${where}, ${consequence}:`,
    "",
    ...table(side.violations),
  ];
}

const [branchResults, mainResults, ...arms] = process.argv.slice(2);
if (!branchResults || !mainResults || arms.length === 0) {
  process.stderr.write("Usage: gate-verdict.ts <branch results> <main results> <arm>...\n");
  process.exit(1);
}

const branch = hardRulesIn(branchResults, arms);
const main = hardRulesIn(mainResults, arms);
const verdict = verdictOf(branch);

const report = [
  `### Verdict: ${verdict}`,
  "",
  ...section(branch, "this branch", "which fail the gate"),
  "",
  ...section(main, "main", "reported only"),
];
process.stdout.write(`${report.join("\n")}\n`);
if (verdict !== "pass") process.exitCode = 1;
