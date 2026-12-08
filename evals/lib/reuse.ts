import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { confirmation } from "./collapse.ts";
import type { PlannedCell, Side } from "./plan.ts";
import { skillFiles, skillsOfArm } from "./skills.ts";

export const reuseHours = 24;
export const reusePrefix = "stage1-";
export const rerunPrefix = "reruns-";
export const harnessPaths = [
  "evals/lib",
  "evals/journeys",
  "evals/scripts",
  "evals/package.json",
  "evals/package-lock.json",
  ".github/workflows/run-evals.yml",
];

export type StageOneInputs = {
  side: Side;
  arm: string;
  agentCli: string;
  skills: string;
  harness: string;
  effort: string;
  cells: Pick<PlannedCell, "model" | "scenario" | "runs">[];
};

export type Reusable = { run: number; created: string };

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

export function contentHash(files: Record<string, string>): string {
  const entries = Object.keys(files)
    .sort()
    .map((path) => [path, sha256(files[path] ?? "")]);
  return sha256(JSON.stringify(entries));
}

const experimentsDir = fileURLToPath(new URL("../journeys/experiments/", import.meta.url));

const byCell = (a: PlannedCell, b: PlannedCell): number =>
  [a.side, a.arm, a.model, a.scenario]
    .join("\n")
    .localeCompare([b.side, b.arm, b.model, b.scenario].join("\n"));

export function rerunKey(stageOne: Record<Side, string>, plan: PlannedCell[]): string {
  const cells = plan
    .map(({ side, arm, model, scenario, runs }) => ({ side, arm, model, scenario, runs }))
    .sort(byCell);
  return sha256(JSON.stringify({ stageOne, cells, schedule: confirmation })).slice(0, 40);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export async function skillsOfArmFile(arm: string): Promise<{ agent: string; skills: string }> {
  const experiment: unknown = await import(pathToFileURL(join(experimentsDir, `${arm}.ts`)).href);
  const config = isRecord(experiment) && isRecord(experiment.default) ? experiment.default : {};
  return {
    agent: typeof config.agent === "string" ? config.agent : "",
    skills: contentHash(skillFiles(skillsOfArm(config) ?? [], "")),
  };
}

export function stageOneKey(inputs: StageOneInputs): string {
  const cells = inputs.cells
    .map(({ model, scenario, runs }) => ({ model, scenario, runs }))
    .sort((a, b) =>
      a.model === b.model ? a.scenario.localeCompare(b.scenario) : a.model.localeCompare(b.model),
    );
  return sha256(JSON.stringify({ ...inputs, cells })).slice(0, 40);
}

export function newestReusable(listing: unknown, now: Date): Reusable | undefined {
  const artifacts = isRecord(listing) && Array.isArray(listing.artifacts) ? listing.artifacts : [];
  const oldest = now.getTime() - reuseHours * 3600 * 1000;
  return artifacts
    .flatMap((artifact: unknown) => {
      if (!isRecord(artifact) || artifact.expired !== false) return [];
      const run = artifact.workflow_run;
      const created = artifact.created_at;
      if (!isRecord(run) || typeof run.id !== "number" || typeof created !== "string") return [];
      const fromThisRepository =
        typeof run.repository_id === "number" && run.head_repository_id === run.repository_id;
      const time = Date.parse(created);
      return fromThisRepository && time >= oldest && time <= now.getTime()
        ? [{ run: run.id, created }]
        : [];
    })
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .at(0);
}
