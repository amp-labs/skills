import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { expect, test } from "vite-plus/test";
import { allSkills } from "../lib/skills.ts";

const skillMd = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../skills/${name}/SKILL.md`, import.meta.url)), "utf-8");

const frontmatterOf = (markdown: string): unknown => parse(markdown.split("---\n")[1] ?? "");

const isSkillMetadata = (value: unknown): value is { name: unknown; description: unknown } =>
  typeof value === "object" && value !== null && "name" in value && "description" in value;

test.each(allSkills())("%s has a name equal to its folder and a short description", (name) => {
  const metadata = frontmatterOf(skillMd(name));
  expect(isSkillMetadata(metadata)).toBe(true);
  if (!isSkillMetadata(metadata)) return;
  expect(metadata.name).toBe(name);
  expect(typeof metadata.description).toBe("string");
  expect(String(metadata.description).length).toBeLessThanOrEqual(1024);
});
