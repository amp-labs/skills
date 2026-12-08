import { fileURLToPath } from "node:url";
import { armsForSkillsInBoth } from "../lib/release.ts";

const [skillsDir, baselineSkillsDir] = process.argv.slice(2);
if (!skillsDir || !baselineSkillsDir) {
  process.stderr.write("Usage: release-arms.ts <skills dir> <baseline skills dir>\n");
  process.exit(1);
}
const experimentsDir = fileURLToPath(new URL("../journeys/experiments/", import.meta.url));
const { skills, arms } = armsForSkillsInBoth(experimentsDir, skillsDir, baselineSkillsDir);
if (arms.length === 0) {
  process.stderr.write(
    skills.length === 0
      ? "No skill is in both sides' skills, so there is nothing to compare\n"
      : `No arm in journeys/experiments names ${skills.join(", ")}\n`,
  );
  process.exit(1);
}
process.stderr.write(`Skills in both: ${skills.join(" ")}\n`);
process.stdout.write(`${arms.join(" ")}\n`);
