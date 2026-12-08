import { isSide, planCells } from "../lib/plan.ts";

const [side, suiteDir, ...arms] = process.argv.slice(2);
if (!isSide(side) || !suiteDir || arms.length === 0) {
  process.stderr.write("Usage: plan-cells.ts <branch|main> <suite dir> <arm>...\n");
  process.exit(1);
}
const cells = await planCells(side, suiteDir, arms, {
  models: process.env.EVAL_MODELS,
  scenarios: process.env.EVAL_SCENARIOS,
});
process.stdout.write(`${JSON.stringify(cells)}\n`);
