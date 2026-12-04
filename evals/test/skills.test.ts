import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { expect, test } from "vite-plus/test";
import { designs, designSkills, skillFiles, skillsRoot } from "../lib/skills.ts";

test("each design's arm writes its skills where the agent looks for them", async () => {
  const recording = designs().flatMap((design) => {
    const { names, root } = designSkills(design);
    return [
      `${design}: ${names.join(", ")}`,
      ...Object.keys(skillFiles(names, ".claude/skills", root))
        .sort()
        .map((path) => `  ${path}`),
      "",
    ];
  });
  await expect(recording.join("\n")).toMatchFileSnapshot("recordings/skills/designs.txt");
});

test("skill arms still read skills/ when no other folder is given", () => {
  const files = skillFiles(["amp-cli"], ".agents/skills");
  expect(files[".agents/skills/amp-cli/SKILL.md"]).toBe(
    readFileSync(join(skillsRoot, "amp-cli", "SKILL.md"), "utf-8"),
  );
});

test("an unknown design names the designs there are", () => {
  expect(() => designSkills("no-such-design")).toThrow(
    `No design "no-such-design" in evals/designs. Designs: ${designs().join(", ")}`,
  );
});

const frontmatterOf = (skillMd: string): unknown => parse(skillMd.split("---\n")[1] ?? "");

const isSkillMetadata = (value: unknown): value is { name: unknown; description: unknown } =>
  typeof value === "object" && value !== null && "name" in value && "description" in value;

test.each(
  designs().flatMap((design) => {
    const { names, root } = designSkills(design);
    return names.map((name) => ({ design, name, path: join(root, name, "SKILL.md") }));
  }),
)("$design/$name has a name equal to its folder and a short description", ({ name, path }) => {
  const metadata = frontmatterOf(readFileSync(path, "utf-8"));
  expect(isSkillMetadata(metadata)).toBe(true);
  if (!isSkillMetadata(metadata)) return;
  expect(metadata.name).toBe(name);
  expect(typeof metadata.description).toBe("string");
  expect(String(metadata.description).length).toBeLessThanOrEqual(1024);
});
