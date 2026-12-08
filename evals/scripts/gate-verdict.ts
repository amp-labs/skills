import { readFileSync } from "node:fs";
import {
  brokeAHardRule,
  collapseFlags,
  collapseSignificance,
  confirmation,
  type Judged,
  judge,
} from "../lib/collapse.ts";
import type { Counts } from "../lib/fisher.ts";
import { type CheckedRun, checkPlannedRuns, isInvalid } from "../lib/gate.ts";
import { readPlan } from "../lib/plan.ts";
import {
  type ArmVerdict,
  firstLook,
  judgeArm,
  rerunPlan,
  secondStageRuns,
  totals,
  worseRule,
} from "../lib/worse.ts";

type Verdict = "pass" | "broke" | "worse" | "invalid";

const verdictOf = (broken: boolean, worse: boolean, invalid: CheckedRun[]): Verdict => {
  if (broken) return "broke";
  if (worse) return "worse";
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

const pValue = (p: number): string => (p < 0.0001 ? p.toExponential(1) : p.toFixed(4));

const percentage = (value: number): string => (value * 100).toFixed(1);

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
      ? `These scenarios failed more runs on this branch than on main, so each one ran ${reruns} more times on both sides, alternating. A collapse, which fails the gate, needs p < ${collapseSignificance} in a one-sided Fisher exact test over all the runs.`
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
        pValue(p),
        result(rerun, complete, collapsed),
        "",
      ]
        .join(" | ")
        .trim(),
    ),
  ];
}

const armResults: Record<ArmVerdict["result"], string> = {
  worse: "**worse**",
  "no drop": "no significant drop",
  "not decided": "not decided, some runs are unusable",
  "not rerun": "second stage not run, because a hard rule already fails the gate",
};

function armComparisons(verdicts: ArmVerdict[]): string[] {
  const [first] = verdicts;
  if (!first) return ["No arm ran on both sides, so none was compared with main."];
  const { firstLook: early, futility, overall } = first.look.boundaries;
  return [
    `Each arm is compared with main within each model and scenario: a one-sided exact test, conditional on each pair's failed runs, of whether this branch fails more runs than main. With ${verdicts.length} ${verdicts.length === 1 ? "arm" : "arms"} compared, an arm is worse at p ≤ ${pValue(early)}, has no significant drop at p > ${futility}, and otherwise runs every pair ${secondStageRuns} more times on both sides, alternating. It is then worse when the p of both stages, exact for this rule, is at most ${pValue(overall)}. Across the arms, a change that alters nothing is called worse at most ${worseRule.falseAlarmBudget * 100}% of the time. Worse fails the gate. The drop is main's pass rate minus this branch's over all the arm's runs, in points, with an approximate 95% interval.`,
    "",
    "| Arm | Models × scenarios | First runs, main → branch | p | Second stage, main → branch | p, both stages | Drop, points | 95% interval | Result |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...verdicts.map(({ look, second, drop, p, result }) =>
      [
        "",
        look.arm,
        look.cells.length,
        sides(totals(look.cells)),
        pValue(look.p),
        second ? sides(totals(second)) : "-",
        second ? pValue(p) : "-",
        percentage(drop.drop),
        `${percentage(drop.low)} to ${percentage(drop.high)}`,
        armResults[result],
        "",
      ]
        .join(" | ")
        .trim(),
    ),
  ];
}

const skillsIdenticalFlag = "--skills-identical=";
const args = process.argv.slice(2);
const identicalArms = args
  .filter((arg) => arg.startsWith(skillsIdenticalFlag))
  .flatMap((arg) => arg.slice(skillsIdenticalFlag.length).split(","))
  .filter((arm) => arm !== "");
const [planFile, branchResults, mainResults, confirmedBranch, confirmedMain] = args.filter(
  (arg) => !arg.startsWith(skillsIdenticalFlag),
);
if (!planFile || !branchResults || !mainResults || !confirmedBranch || !confirmedMain) {
  process.stderr.write(
    "Usage: gate-verdict.ts [--skills-identical=<arm>,...] <plan.json> <branch results> <main results> <confirmed branch> <confirmed main>\n",
  );
  process.exit(1);
}

function identicalSkills(arms: string[]): string[] {
  if (arms.length === 0) return [];
  const names = arms.length === 1 ? arms[0] : `${arms.slice(0, -1).join(", ")} and ${arms.at(-1)}`;
  const these = arms.length === 1 ? "this arm" : "these arms";
  const them = arms.length === 1 ? "it" : "them";
  return [
    `Skills are identical on both sides for ${names}, so there was no comparison: main did not run ${these}, and this branch's runs of ${them} were checked only for hard rules and run health.`,
    "",
  ];
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const runs = checkPlannedRuns(plan, { branch: branchResults, main: mainResults });
const flags = collapseFlags(runs);
const rerun = !brokeAHardRule(runs);
const looks = firstLook(runs);
const confirmed = rerun
  ? checkPlannedRuns(rerunPlan(flags, looks), { branch: confirmedBranch, main: confirmedMain })
  : [];
const judged = flags.map((flag) => judge(flag, runs, confirmed));
const arms = looks.map((look) => judgeArm(look, confirmed, rerun));
const asRerun = (run: CheckedRun): CheckedRun => ({ ...run, run: `rerun ${run.run}` });
const all = [...runs, ...confirmed.map(asRerun)];
const branch = all.filter((run) => run.side === "branch");
const main = all.filter((run) => run.side === "main");
const invalid = all.filter(isInvalid);
const verdict = verdictOf(
  branch.some((run) => run.hardRules.length > 0) || judged.some((each) => rerun && each.collapsed),
  arms.some((arm) => arm.result === "worse"),
  invalid,
);

const report = [
  `### Verdict: ${verdict}`,
  "",
  ...identicalSkills(identicalArms),
  ...violations(branch, "this branch", "which fail the gate"),
  "",
  ...violations(main, "main", "reported only"),
  "",
  ...collapses(judged, rerun),
  "",
  ...armComparisons(arms),
  ...invalidRuns(invalid),
];
process.stdout.write(`${report.join("\n")}\n`);
if (verdict !== "pass") process.exitCode = 1;
