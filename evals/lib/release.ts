import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const releaseTag = /^v(\d+)\.(\d+)\.(\d+)$/;

const byVersion = (a: number[], b: number[]): number =>
  a.reduce((order, part, index) => order || part - (b[index] ?? 0), 0);

export function latestRelease(tags: string[]): string | undefined {
  const releases = tags.flatMap((tag) => {
    const match = releaseTag.exec(tag.trim());
    return match ? [{ tag: tag.trim(), version: match.slice(1).map(Number) }] : [];
  });
  releases.sort((a, b) => byVersion(b.version, a.version));
  return releases[0]?.tag;
}

const skillsIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

export function armsForSkillsInBoth(
  experimentsDir: string,
  skillsDir: string,
  baselineSkillsDir: string,
): { skills: string[]; arms: string[] } {
  const baseline = skillsIn(baselineSkillsDir);
  const skills = skillsIn(skillsDir)
    .filter((skill) => baseline.includes(skill))
    .sort();
  const arms = readdirSync(experimentsDir)
    .filter((file) => file.endsWith(".ts"))
    .filter((file) => {
      const source = readFileSync(join(experimentsDir, file), "utf-8");
      return skills.some((skill) => source.includes(`"${skill}"`));
    })
    .map((file) => file.replace(/\.ts$/, ""))
    .sort();
  return { skills, arms };
}

export type WeeklyRefs = {
  head: string;
  headCommit: string;
  baseline: string;
  baselineCommit: string;
  skillsIdentical: boolean;
};

export function weeklyNote(refs: WeeklyRefs): string {
  const head = `\`${refs.head}\` (${refs.headCommit.slice(0, 7)})`;
  const baseline = `\`${refs.baseline}\` (${refs.baselineCommit.slice(0, 7)})`;
  if (refs.skillsIdentical)
    return `The skills of ${head} are identical to those of ${baseline}, so only \`${refs.head}\` ran, with nothing to compare. This run checks hard rules and run health on today's models and agent CLIs, not a skill change. Below, "this branch" is \`${refs.head}\`, and the "main" side did not run.`;
  return `Compared the skills of ${head} with those of ${baseline}. Below, "this branch" is \`${refs.head}\` and "main" is \`${refs.baseline}\`.`;
}

export type DriftReport = {
  head: string;
  run: string;
  summary: string | undefined;
};

const listed = (items: string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");

function reason(summary: string): string {
  const verdict = /^### Verdict: (.+)$/m.exec(summary)?.[1];
  if (verdict === "broke") return "a run broke a hard rule, or a scenario collapsed";
  if (verdict === "invalid") return "some runs have no usable result, even after a retry";
  if (!verdict) return "it produced no verdict";
  if (verdict !== "pass") return `the verdict is ${verdict}`;
  const dropped = [...summary.matchAll(/^\| ([^|]+?) \|.*\| \*\*dropped\*\* \|/gm)].map(
    (row) => row[1] ?? "",
  );
  if (dropped.length === 0) return "the verdict is pass, but a step of the run failed";
  const baseline = /"main" is `([^`]+)`/.exec(summary)?.[1] ?? "the release";
  return `the verdict is pass, but ${listed(dropped)} failed significantly more runs than ${baseline} (pooled test)`;
}

export function driftIssue({ head, run, summary }: DriftReport): string {
  return [
    `The weekly evals of \`${head}\` did not pass: ${reason(summary ?? "")}.`,
    "",
    `[eval-weekly run](${run})`,
    "",
    summary?.trim() || "The run has no eval report. Open the run to see which job failed.",
    "",
  ].join("\n");
}
