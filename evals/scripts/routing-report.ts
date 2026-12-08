import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { directories } from "../lib/results.ts";
import {
  designs,
  type Job,
  jobs,
  type RoutingOutcome,
  routingArmParts,
  routingOutcome,
  routingPrompts,
  skillsLabel,
} from "../lib/routing.ts";
import { scheduledModels } from "../lib/tier-plan.ts";

type Run = { id: string; job: Job; outcome: RoutingOutcome | null };

const noTranscript = "no transcript";

const holdsScenarios = (dir: string) =>
  directories(dir).some((child) => existsSync(join(dir, child, "summary.json")));

function latestRunsByModel(armDir: string): { model: string; dir: string }[] {
  const latest = (dir: string) =>
    directories(dir)
      .filter((child) => holdsScenarios(join(dir, child)))
      .at(-1);
  const narrowed = latest(armDir);
  if (narrowed !== undefined) return [{ model: "", dir: join(armDir, narrowed) }];
  return directories(armDir).flatMap((model) => {
    const run = latest(join(armDir, model));
    return run === undefined ? [] : [{ model, dir: join(armDir, model, run) }];
  });
}

function usableTranscript(path: string): string | undefined {
  if (!existsSync(path)) return undefined;
  const transcript = readFileSync(path, "utf-8");
  return transcript.trim() === "" ? undefined : transcript;
}

function runsIn(dir: string, arm: string): Run[] {
  const { agent, design } = routingArmParts(arm);
  const jobOf = new Map(routingPrompts().map(({ id, job }) => [id, job]));
  return directories(dir).flatMap((id) => {
    const job = jobOf.get(id);
    if (job === undefined) return [];
    return directories(join(dir, id))
      .filter((run) => /^run-\d+$/.test(run))
      .map((run) => {
        const transcript = usableTranscript(join(dir, id, run, "transcript-raw.jsonl"));
        return {
          id,
          job,
          outcome:
            transcript === undefined
              ? null
              : routingOutcome(transcript, agent, designs[design], job),
        };
      });
  });
}

const percent = (part: number, whole: number) =>
  whole === 0 ? "-" : `${((100 * part) / whole).toFixed(1)}%`;

const unrunPrompts = (runs: Run[]): string[] =>
  routingPrompts()
    .filter(({ id }) => !runs.some((run) => run.id === id))
    .map(({ id }) => id);

const unmeasuredPrompts = (runs: Run[]): string[] =>
  routingPrompts()
    .filter(({ id }) => !runs.some((run) => run.id === id && run.outcome !== null))
    .map(({ id }) => id);

const promptsWithoutTranscript = (runs: Run[]): string[] => {
  const unrun = unrunPrompts(runs);
  return unmeasuredPrompts(runs).filter((id) => !unrun.includes(id));
};

function report(arm: string, model: string, runs: Run[]): string {
  const { design } = routingArmParts(arm);
  const labelOf = (run: Run) => (run.outcome ? skillsLabel(run.outcome.loaded) : noTranscript);
  const singles = designs[design].skills().map((skill) => skillsLabel([skill]));
  const columns = [
    ...new Set([
      ...singles,
      "none",
      ...runs.map(labelOf).filter((label) => label !== noTranscript),
    ]),
    ...(runs.some((run) => run.outcome === null) ? [noTranscript] : []),
  ];
  const scored = runs.flatMap((run) => (run.outcome ? [run.outcome] : []));
  const correct = scored.filter((outcome) => outcome.correct).length;
  const unrun = unrunPrompts(runs);
  const withoutTranscript = promptsWithoutTranscript(runs);
  const misrouted = runs.flatMap((run) =>
    run.outcome && !run.outcome.correct
      ? [
          `- ${run.id} (${run.job}): loaded ${skillsLabel(run.outcome.loaded)}, expected ${skillsLabel(run.outcome.expected)}`,
        ]
      : [],
  );
  return [
    `### ${arm}${model ? ` (${model.split("?")[0]})` : ""}`,
    "",
    `Routing accuracy: ${correct}/${scored.length} (${percent(correct, scored.length)}) of the runs with a transcript. Runs without one: ${runs.length - scored.length}.`,
    "",
    `| Job | Expected | ${columns.join(" | ")} |`,
    `| --- | --- | ${columns.map(() => "---").join(" | ")} |`,
    ...jobs.map((job) => {
      const ofJob = runs.filter((run) => run.job === job);
      const counts = columns.map((column) => ofJob.filter((run) => labelOf(run) === column).length);
      return `| ${job} | ${skillsLabel(designs[design].skillsForJob[job])} | ${counts.join(" | ")} |`;
    }),
    "",
    ...(misrouted.length > 0 ? ["Misrouted:", "", ...misrouted, ""] : []),
    ...(unrun.length > 0 ? [`Missing: ${unrun.join(", ")}`, ""] : []),
    ...(withoutTranscript.length > 0 ? [`No transcript: ${withoutTranscript.join(", ")}`, ""] : []),
  ].join("\n");
}

const plannedModels = process.env.EVAL_MODELS?.split(/\s+/).filter((model) => model !== "");
let incomplete = false;

const [resultsDir = "routing/results", ...arms] = process.argv.slice(2);
if (arms.length === 0) {
  process.stderr.write("usage: node scripts/routing-report.ts <results dir> <arm>...\n");
  process.exit(1);
}
const sections = arms.flatMap((arm) => {
  if (plannedModels !== undefined && scheduledModels(arm, plannedModels).length === 0) return [];
  const found = latestRunsByModel(join(resultsDir, arm)).map(({ model, dir }) => ({
    model,
    runs: runsIn(dir, arm),
  }));
  const unrunModels = scheduledModels(arm, plannedModels ?? []).filter(
    (model) => !found.some((byModel) => byModel.model.split("?")[0] === model),
  );
  const missing = [
    ...unrunModels.map((model) => `${arm} (${model})`),
    ...(found.length === 0 && unrunModels.length === 0 ? [arm] : []),
  ];
  if (missing.length > 0 || found.some(({ runs }) => unmeasuredPrompts(runs).length > 0))
    incomplete = true;
  return [
    ...found.map(({ model, runs }) => report(arm, model, runs)),
    ...missing.map((heading) => `### ${heading}\n\nNo results.\n`),
  ];
});
process.stdout.write(sections.join("\n"));
if (incomplete) process.exitCode = 1;
