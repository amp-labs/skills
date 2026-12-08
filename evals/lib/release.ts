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
