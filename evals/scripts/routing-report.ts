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

function runsIn(dir: string, arm: string): Run[] {
  const { agent, design } = routingArmParts(arm);
  const jobOf = new Map(routingPrompts().map(({ id, job }) => [id, job]));
  return directories(dir).flatMap((id) => {
    const job = jobOf.get(id);
    if (job === undefined) return [];
    return directories(join(dir, id))
      .filter((run) => /^run-\d+$/.test(run))
      .map((run) => {
        const transcript = join(dir, id, run, "transcript-raw.jsonl");
        return {
          id,
          job,
          outcome: existsSync(transcript)
            ? routingOutcome(readFileSync(transcript, "utf-8"), agent, designs[design], job)
            : null,
        };
      });
  });
}

const percent = (part: number, whole: number) =>
  whole === 0 ? "-" : `${((100 * part) / whole).toFixed(1)}%`;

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
  ].join("\n");
}

const [resultsDir = "routing/results", ...arms] = process.argv.slice(2);
if (arms.length === 0) {
  process.stderr.write("usage: node scripts/routing-report.ts <results dir> <arm>...\n");
  process.exit(1);
}
const sections = arms.flatMap((arm) => {
  const found = latestRunsByModel(join(resultsDir, arm));
  if (found.length === 0) return [`### ${arm}\n\nNo results.\n`];
  return found.map(({ model, dir }) => report(arm, model, runsIn(dir, arm)));
});
process.stdout.write(sections.join("\n"));
