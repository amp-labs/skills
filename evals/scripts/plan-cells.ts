import { isSide, planCells } from "../lib/plan.ts";

const [side, ...arms] = process.argv.slice(2);
if (!isSide(side) || arms.length === 0) {
  process.stderr.write(
    "Usage: EVAL_SKILLS_ROOT=<skills dir> plan-cells.ts <branch|main> <arm>...\n",
  );
  process.exit(1);
}
try {
  const cells = await planCells(side, arms, {
    models: process.env.EVAL_MODELS,
    scenarios: process.env.EVAL_SCENARIOS,
  });
  process.stdout.write(`${JSON.stringify(cells)}\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
