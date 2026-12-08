import { skillsOfArmFile } from "../lib/reuse.ts";

const arms = process.argv.slice(2);
if (arms.length === 0) {
  process.stderr.write("Usage: EVAL_SKILLS_ROOT=<skills> arm-skills.ts <arm>...\n");
  process.exit(1);
}

try {
  const skills = await Promise.all(
    arms.map(async (arm) => ({ arm, skills: (await skillsOfArmFile(arm)).skills })),
  );
  process.stdout.write(`${JSON.stringify(skills)}\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
