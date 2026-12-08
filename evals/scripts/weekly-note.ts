import { weeklyNote } from "../lib/release.ts";

const [head, headCommit, baseline, baselineCommit, skills] = process.argv.slice(2);
if (
  !head ||
  !headCommit ||
  !baseline ||
  !baselineCommit ||
  !skills ||
  !["identical", "changed"].includes(skills)
) {
  process.stderr.write(
    "Usage: weekly-note.ts <head ref> <head commit> <baseline ref> <baseline commit> <identical|changed>\n",
  );
  process.exit(1);
}
process.stdout.write(
  `${weeklyNote({ head, headCommit, baseline, baselineCommit, skillsIdentical: skills === "identical" })}\n`,
);
