import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const skillsRoot = process.env.EVAL_SKILLS_ROOT
  ? resolve(process.env.EVAL_SKILLS_ROOT)
  : fileURLToPath(new URL("../../skills/", import.meta.url));

const skillsByArm = new WeakMap<object, string[]>();

export const recordSkillsOfArm = (config: object, skills: string[]): void => {
  skillsByArm.set(config, skills);
};

export const skillsOfArm = (config: object): string[] | undefined => skillsByArm.get(config);

export const hasSkill = (name: string): boolean => existsSync(join(skillsRoot, name));

export const allSkills = (): string[] =>
  readdirSync(skillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

export function skillFiles(names: string[], targetDir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of names) {
    const dir = join(skillsRoot, name);
    for (const path of walk(dir)) {
      files[join(targetDir, name, relative(dir, path))] = readFileSync(path, "utf-8");
    }
  }
  return files;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
