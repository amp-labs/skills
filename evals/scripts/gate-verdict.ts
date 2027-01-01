import { readFileSync } from "node:fs";
import {
  brokeAHardRule,
  collapseFlags,
  collapseSignificance,
  confirmation,
  confirmationPlan,
  type Judged,
  judge,
} from "../lib/collapse.ts";
import { type Counts, toNumber } from "../lib/fisher.ts";
import {
  type CheckedRun,
  checkPlannedRuns,
  countsTowardGate,
  isControl,
  isInvalid,
} from "../lib/gate.ts";
import { readPlan } from "../lib/plan.ts";

type Verdict = "pass" | "broke" | "invalid";

const verdictOf = (broken: boolean, invalid: CheckedRun[]): Verdict => {
  if (broken) return "broke";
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
  const usable = runs.filter((run) => !isInvalid(run)).length;
  const checked = `Checked ${usable} usable of ${runs.length} planned runs on ${where}`;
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

const sides = ({ main, branch }: Record<"main" | "branch", Counts>): string =>
  `${main.passed}/${main.total} → ${branch.passed}/${branch.total}`;

function result(rerun: boolean, complete: boolean, collapsed: boolean): string {
  if (!rerun) return "not rerun";
  if (!complete) return "not decided, some runs are unusable";
  return collapsed ? "**scenario collapsed**" : "flagged, not confirmed";
}

function collapses(judged: Judged[], rerun: boolean): string[] {
  if (judged.length === 0)
    return ["No scenario failed enough more runs on this branch than on main to rerun it."];
  const reruns = confirmation.rounds * confirmation.runsPerRound;
  return [
    rerun
      ? `These scenarios failed more runs on this branch than on main, so each one ran ${reruns} more times on both sides, alternating. A collapse, which fails the gate, needs p < ${toNumber(collapseSignificance)} in a one-sided Fisher exact test over all the runs.`
      : "These scenarios failed more runs on this branch than on main. They were not rerun, because a hard rule already fails the gate.",
    "",
    "| Flagged on | Arm | Model | Scenario | First runs, main → branch | All runs, main → branch | p | Result |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...judged.map(({ flag, first, all, p, complete, collapsed }) =>
      [
        "",
        flag.kind === "cell" ? "one model" : "all its models",
        flag.arm,
        flag.models.join(", "),
        flag.scenario,
        sides(first),
        sides(all),
        p < 0.0001 ? p.toExponential(1) : p.toFixed(4),
        result(rerun, complete, collapsed),
        "",
      ]
        .join(" | ")
        .trim(),
    ),
  ];
}

function controlReport(controls: CheckedRun[]): string[] {
  if (controls.length === 0) return [];
  const invalid = controls.filter(isInvalid);
  const problems = new Map<string, number>();
  for (const { side, arm, model, outcome } of invalid) {
    const key = `${side} · ${arm} · ${model} · ${outcome}`;
    problems.set(key, (problems.get(key) ?? 0) + 1);
  }
  const violationCount = controls.reduce((sum, run) => sum + run.hardRules.length, 0);
  return [
    "",
    "<details>",
    `<summary>No-skill controls (report only) · ${violationCount} hard-rule violations · ${invalid.length} unusable runs</summary>`,
    "",
    ...violations(
      controls.filter((run) => run.side === "branch"),
      "this branch",
      "reported only",
    ),
    "",
    ...violations(
      controls.filter((run) => run.side === "main"),
      "main",
      "reported only",
    ),
    "",
    ...[...problems].map(([problem, count]) => `- ${problem} (${count})`),
    "",
    "</details>",
  ];
}

const skillsIdenticalFlag = "--skills-identical";
const args = process.argv.slice(2);
const skillsIdentical = args.includes(skillsIdenticalFlag);
const [planFile, branchResults, mainResults, confirmedBranch, confirmedMain] = args.filter(
  (arg) => arg !== skillsIdenticalFlag,
);
if (!planFile || !branchResults || !mainResults || !confirmedBranch || !confirmedMain) {
  process.stderr.write(
    "Usage: gate-verdict.ts [--skills-identical] <plan.json> <branch results> <main results> <confirmed branch> <confirmed main>\n",
  );
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const planned = checkPlannedRuns(plan, { branch: branchResults, main: mainResults });
const runs = planned.filter(countsTowardGate);
const controls = planned.filter((run) => isControl(run.arm));
const flags = collapseFlags(runs);
const rerun = !brokeAHardRule(runs);
const confirmed = rerun
  ? checkPlannedRuns(confirmationPlan(flags), { branch: confirmedBranch, main: confirmedMain })
  : [];
const judged = flags.map((flag) => judge(flag, runs, confirmed));
const asConfirmation = (run: CheckedRun): CheckedRun => ({
  ...run,
  run: `confirmation ${run.run}`,
});
const all = [...runs, ...confirmed.map(asConfirmation)];
const branch = all.filter((run) => run.side === "branch");
const main = all.filter((run) => run.side === "main");
const invalid = all.filter(isInvalid);
const verdict = verdictOf(
  brokeAHardRule(all) || judged.some((each) => rerun && each.collapsed),
  invalid,
);

const report = [
  `### Verdict: ${verdict}`,
  "",
  ...(skillsIdentical
    ? [
        "This branch's skills are unchanged since the merge base with main, so only the branch ran and nothing is compared. Hard rules and unusable runs still count.",
        "",
      ]
    : []),
  ...(controls.length > 0 ? ["Only runs with skills count toward the gate.", ""] : []),
  ...(runs.length === 0 && controls.length > 0
    ? ["No runs with skills were planned."]
    : [
        ...violations(branch, "this branch", "which fail the gate"),
        ...(skillsIdentical
          ? []
          : ["", ...violations(main, "main", "reported only"), "", ...collapses(judged, rerun)]),
        ...invalidRuns(invalid),
      ]),
  ...controlReport(controls),
];
process.stdout.write(`${report.join("\n")}\n`);
if (verdict !== "pass") process.exitCode = 1;
