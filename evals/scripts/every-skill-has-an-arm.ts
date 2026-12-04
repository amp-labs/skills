import { readdirSync, readFileSync } from "node:fs";
import { allSkills, designs } from "../lib/skills.ts";

const armsDir = new URL("../experiments/", import.meta.url);

const armSources = readdirSync(armsDir).map((file) =>
  readFileSync(new URL(file, armsDir), "utf-8"),
);
const skillsWithoutArm = allSkills().filter(
  (skill) => !armSources.some((source) => source.includes(`"${skill}"`)),
);
const designsWithoutArm = designs().filter(
  (design) => !armSources.some((source) => source.includes(`designSkills("${design}")`)),
);

if (skillsWithoutArm.length > 0) {
  process.stderr.write(
    `Add an arm in evals/experiments for each skill. Missing: ${skillsWithoutArm.join(", ")}\n`,
  );
  process.exitCode = 1;
}

if (designsWithoutArm.length > 0) {
  process.stderr.write(
    `Add an arm in evals/experiments for each design. Missing: ${designsWithoutArm.join(", ")}\n`,
  );
  process.exitCode = 1;
}
