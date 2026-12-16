import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { brokenHardRules } from "./eval-output.ts";
import type { PlannedCell, Side } from "./plan.ts";
import { latestRuns } from "./results.ts";
import { type Outcome, packedOutcome, runOutcome } from "./run-outcome.ts";

export type CheckedRun = Omit<PlannedCell, "runs"> & {
  run: string;
  outcome: Outcome | "missing";
  hardRules: string[];
};

export const isControl = (arm: string): boolean =>
  arm === "claude-no-skills" || arm === "codex-no-skills";

export const countsTowardGate = ({ arm }: { arm: string }): boolean => !isControl(arm);

const invalidOutcomes: (Outcome | "missing")[] = [
  "missing",
  "infrastructure error",
  "checks did not all run",
];

export const isInvalid = (run: CheckedRun): boolean =>
  invalidOutcomes.includes(run.outcome) && run.hardRules.length === 0;

const readIfExists = (path: string): string | undefined =>
  existsSync(path) ? readFileSync(path, "utf-8") : undefined;

function checkRun(dir: string): Pick<CheckedRun, "outcome" | "hardRules"> {
  const result: unknown = JSON.parse(readIfExists(join(dir, "result.json")) ?? "null");
  const evalOutput = readIfExists(join(dir, "outputs", "eval.txt"));
  const { outcome, hostHardRule } = packedOutcome(result) ?? runOutcome(result, evalOutput);
  return {
    outcome,
    hardRules: [...brokenHardRules(evalOutput), ...(hostHardRule ? [hostHardRule] : [])],
  };
}

const missing: Pick<CheckedRun, "outcome" | "hardRules"> = { outcome: "missing", hardRules: [] };

export function checkPlannedRuns(
  plan: PlannedCell[],
  resultsDirs: Record<Side, string>,
): CheckedRun[] {
  const runsBySideAndArm = new Map<string, ReturnType<typeof latestRuns>>();
  const runsOf = (side: Side, arm: string) => {
    const key = `${side}/${arm}`;
    const runs = runsBySideAndArm.get(key) ?? latestRuns(resultsDirs[side], arm);
    runsBySideAndArm.set(key, runs);
    return runs;
  };
  return plan.flatMap(({ runs, ...cell }) =>
    Array.from({ length: runs }, (_, index) => {
      const run = `run-${index + 1}`;
      const found = runsOf(cell.side, cell.arm).find(
        (each) =>
          each.modelDir === cell.model && each.scenario === cell.scenario && each.run === run,
      );
      return {
        ...cell,
        run,
        ...(found && existsSync(join(found.dir, "result.json")) ? checkRun(found.dir) : missing),
      };
    }),
  );
}
