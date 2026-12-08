import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { directories } from "./results.ts";
import { hasSkill, skillsOfArm } from "./skills.ts";

export type Side = "branch" | "main";

export type PlannedCell = {
  side: Side;
  arm: string;
  model: string;
  scenario: string;
  runs: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const words = (value: string | undefined): string[] | undefined => {
  const list = value?.split(/\s+/).filter((word) => word !== "");
  return list && list.length > 0 ? list : undefined;
};

export const isSide = (value: unknown): value is Side => value === "branch" || value === "main";

const suiteDir = fileURLToPath(new URL("../journeys/", import.meta.url));

async function experimentOf(side: Side, arm: string): Promise<{ models: string[]; runs: number }> {
  const path = join(suiteDir, "experiments", `${arm}.ts`);
  if (!existsSync(path)) return { models: [], runs: 0 };
  const experiment: unknown = await import(pathToFileURL(path).href);
  const config = isRecord(experiment) && isRecord(experiment.default) ? experiment.default : {};
  const missing = (skillsOfArm(config) ?? []).filter((skill) => !hasSkill(skill));
  if (missing.length > 0 && side === "branch")
    throw new Error(
      `${arm} needs the skill ${missing.join(", ")}, which this branch does not have`,
    );
  if (missing.length > 0) return { models: [], runs: 0 };
  const models = Array.isArray(config.model) ? config.model : [config.model];
  return {
    models: models.filter((model): model is string => typeof model === "string"),
    runs: typeof config.runs === "number" ? config.runs : 1,
  };
}

export async function planCells(
  side: Side,
  arms: string[],
  only: { models?: string; scenarios?: string } = {},
): Promise<PlannedCell[]> {
  const models = words(only.models);
  const scenarios = words(only.scenarios);
  const available = directories(join(suiteDir, "evals"));
  const unknown = scenarios?.filter((scenario) => !available.includes(scenario)) ?? [];
  if (unknown.length > 0) throw new Error(`No scenario ${unknown.join(", ")} in journeys/evals`);
  const planned = available.filter((scenario) => !scenarios || scenarios.includes(scenario));
  const cells = await Promise.all(
    arms.map(async (arm) => {
      const experiment = await experimentOf(side, arm);
      return experiment.models
        .filter((model) => !models || models.includes(model.split("?")[0] ?? ""))
        .flatMap((model) =>
          planned.map((scenario) => ({ side, arm, model, scenario, runs: experiment.runs })),
        );
    }),
  );
  return cells.flat();
}

export function readPlan(value: unknown): PlannedCell[] {
  if (!Array.isArray(value)) throw new Error("the plan is not a list");
  return value.map((cell: unknown) => {
    if (
      isRecord(cell) &&
      isSide(cell.side) &&
      typeof cell.arm === "string" &&
      typeof cell.model === "string" &&
      typeof cell.scenario === "string" &&
      typeof cell.runs === "number"
    )
      return {
        side: cell.side,
        arm: cell.arm,
        model: cell.model,
        scenario: cell.scenario,
        runs: cell.runs,
      };
    throw new Error(`not a planned cell: ${JSON.stringify(cell)}`);
  });
}
