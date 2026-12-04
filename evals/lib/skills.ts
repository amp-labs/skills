import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const skillsRoot = fileURLToPath(new URL("../../skills/", import.meta.url));

const designsRoot = fileURLToPath(new URL("../designs/", import.meta.url));

export const skillsIn = (root: string): string[] =>
  readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

export const allSkills = (): string[] => skillsIn(skillsRoot);

export const designs = (): string[] => skillsIn(designsRoot);

export function designSkills(design: string): { names: string[]; root: string } {
  if (!designs().includes(design))
    throw new Error(`No design "${design}" in evals/designs. Designs: ${designs().join(", ")}`);
  const root = join(designsRoot, design);
  return { names: skillsIn(root), root };
}

export function skillFiles(
  names: string[],
  targetDir: string,
  root: string = skillsRoot,
): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of names) {
    const dir = join(root, name);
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
