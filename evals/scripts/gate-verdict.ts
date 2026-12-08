import { readFileSync } from "node:fs";
import { type CheckedRun, checkPlannedRuns, isInvalid } from "../lib/gate.ts";
import { readPlan } from "../lib/plan.ts";

type Verdict = "pass" | "broke" | "invalid";

const verdictOf = (branchViolations: CheckedRun[], invalid: CheckedRun[]): Verdict => {
  if (branchViolations.length > 0) return "broke";
  if (invalid.length > 0) return "invalid";
  return "pass";
};

const violationTable = (runs: CheckedRun[]): string[] => [
  "| Arm | Model | Scenario | Run | Hard rule |",
  "| --- | --- | --- | --- | --- |",
  ...runs.flatMap(({ arm, model, scenario, run, hardRules }) =>
    hardRules.map((rule) => `| ${arm} | ${model} | ${scenario} | ${run} | ${rule} |`),
  ),
];

const invalidTable = (runs: CheckedRun[]): string[] => [
  "| Side | Arm | Model | Scenario | Run | Problem |",
  "| --- | --- | --- | --- | --- | --- |",
  ...runs.map(
    ({ side, arm, model, scenario, run, outcome }) =>
      `| ${side} | ${arm} | ${model} | ${scenario} | ${run} | ${outcome === "missing" ? "no result" : outcome} |`,
  ),
];

function violations(runs: CheckedRun[], where: string, consequence: string): string[] {
  if (runs.length === 0) return [`No runs planned on ${where}.`];
  const found = runs.filter((run) => run.outcome !== "missing").length;
  const checked = `Checked ${found} of ${runs.length} planned runs on ${where}`;
  const broken = runs.filter((run) => run.hardRules.length > 0);
  if (broken.length === 0) return [`${checked}: no hard-rule violations.`];
  return [`${checked}. Hard-rule violations, ${consequence}:`, "", ...violationTable(broken)];
}

function invalidRuns(runs: CheckedRun[]): string[] {
  if (runs.length === 0) return [];
  return [
    "",
    "These planned runs have no usable result, even after one retry. That is not a problem with the change: rerun the workflow with **Re-run all jobs**.",
    "",
    ...invalidTable(runs),
  ];
}

const [planFile, branchResults, mainResults] = process.argv.slice(2);
if (!planFile || !branchResults || !mainResults) {
  process.stderr.write("Usage: gate-verdict.ts <plan.json> <branch results> <main results>\n");
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const runs = checkPlannedRuns(plan, { branch: branchResults, main: mainResults });
const branch = runs.filter((run) => run.side === "branch");
const main = runs.filter((run) => run.side === "main");
const invalid = runs.filter(isInvalid);
const verdict = verdictOf(
  branch.filter((run) => run.hardRules.length > 0),
  invalid,
);

const report = [
  `### Verdict: ${verdict}`,
  "",
  ...violations(branch, "this branch", "which fail the gate"),
  "",
  ...violations(main, "main", "reported only"),
  ...invalidRuns(invalid),
];
process.stdout.write(`${report.join("\n")}\n`);
if (verdict !== "pass") process.exitCode = 1;
