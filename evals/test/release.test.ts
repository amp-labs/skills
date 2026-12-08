import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "release-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

function run(script: string, args: string[], input = ""): string {
  const result = spawnSync("node", [`scripts/${script}`, ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
    input,
  });
  return [`exit code: ${result.status}`, "stdout:", result.stdout, "stderr:", result.stderr].join(
    "\n",
  );
}

function skillsDir(name: string, skills: string[]): string {
  const dir = join(temp, name);
  mkdirSync(dir);
  for (const skill of skills) mkdirSync(join(dir, skill));
  return dir;
}

const tagLists: Record<string, string[]> = {
  "highest-version-not-text-order": ["v0.1.0", "v0.10.0", "v0.9.3", "v0.2.0"],
  "only-plain-versions": ["v0.1.0", "v1.0.0-rc.1", "amp-cli-v0.0.1", "v2"],
  "no-release-tag": ["amp-cli-v0.0.1", ""],
};

test.each(Object.keys(tagLists))("latest release: %s", async (name) => {
  const tags = tagLists[name] ?? [];
  const recording = [
    `$ printf '${tags.join("\\n")}' | node scripts/latest-release.ts`,
    run("latest-release.ts", [], tags.join("\n")),
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/release/latest-${name}.txt`);
});

const skillSets: Record<string, [string[], string[]]> = {
  "skills-on-both-sides-and-on-one": [
    ["ampersand", "added-skill"],
    ["ampersand", "removed-skill"],
  ],
  "no-skill-on-both-sides": [["added-skill"], ["removed-skill"]],
  "skill-no-arm-names": [["unarmed-skill"], ["unarmed-skill"]],
};

test.each(Object.keys(skillSets))("arms: %s", async (name) => {
  const [skills, baseline] = skillSets[name] ?? [[], []];
  const recording = [
    `$ node scripts/release-arms.ts <skills: ${skills.join(" ")}> <baseline skills: ${baseline.join(" ")}>`,
    run("release-arms.ts", [
      skillsDir(`${name}-skills`, skills),
      skillsDir(`${name}-baseline`, baseline),
    ]),
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/release/arms-${name}.txt`);
});

const notes: Record<string, string[]> = {
  "skills-identical": ["main", "54f3c10aa", "v0.1.0", "0af28d77d", "identical"],
  "skills-changed": ["main", "54f3c10aa", "v0.1.0", "0af28d77d", "changed"],
  "neither-identical-nor-changed": ["main", "54f3c10aa", "v0.1.0", "0af28d77d", "same"],
};

test.each(Object.keys(notes))("report note: %s", async (name) => {
  const args = notes[name] ?? [];
  const recording = [
    `$ node scripts/weekly-note.ts ${args.join(" ")}`,
    run("weekly-note.ts", args),
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/release/note-${name}.txt`);
});
