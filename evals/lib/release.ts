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

export type DriftReport = {
  head: string;
  baseline: string;
  run: string;
  summary: string | undefined;
};

function reason(verdict: string | undefined, baseline: string): string {
  if (verdict === "broke") return "a run broke a hard rule, or a scenario collapsed";
  if (verdict === "invalid") return "some runs have no usable result, even after a retry";
  if (verdict === "pass")
    return `an arm passed significantly less often than on \`${baseline}\`, or produced no results`;
  return "it produced no verdict";
}

export function driftIssue({ head, baseline, run, summary }: DriftReport): string {
  const base = baseline || "the last release";
  const verdict = /^### Verdict: (.+)$/m.exec(summary ?? "")?.[1];
  return [
    `The weekly comparison of \`${head}\` with \`${base}\` did not pass: ${reason(verdict, base)}.`,
    "",
    `[eval-weekly run](${run})`,
    "",
    summary?.trim() || "The run has no eval report. Open the run to see which job failed.",
    "",
  ].join("\n");
}
