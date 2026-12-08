import { planTier } from "../lib/tier-plan.ts";

const arms = process.argv.slice(2);
const models = (process.env.EVAL_MODELS ?? "").split(/\s+/).filter((model) => model !== "");
try {
  const plan = planTier(arms, models).map(({ arm, models }) => ({ arm, models: models.join(" ") }));
  process.stdout.write(`${JSON.stringify(plan)}\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
