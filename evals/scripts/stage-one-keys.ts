import { readFileSync } from "node:fs";
import { isSide, readPlan } from "../lib/plan.ts";
import { skillsOfArmFile, stageOneKey } from "../lib/reuse.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const [planFile, side, ...arms] = process.argv.slice(2);
const { HARNESS, EVAL_EFFORT, AGENT_CLIS } = process.env;
if (!planFile || !isSide(side) || arms.length === 0 || !HARNESS) {
  process.stderr.write(
    "Usage: EVAL_SKILLS_ROOT=<skills> HARNESS=<hashes of harness-paths.ts> AGENT_CLIS=<json> stage-one-keys.ts <plan.json> <branch|main> <arm>...\n",
  );
  process.exit(1);
}

const plan = readPlan(JSON.parse(readFileSync(planFile, "utf-8")));
const clis: unknown = JSON.parse(AGENT_CLIS ?? "{}");

const keysOf = () =>
  Promise.all(
    arms.map(async (arm) => {
      const { agent, skills } = await skillsOfArmFile(arm);
      const agentCli = isRecord(clis) ? clis[agent] : undefined;
      if (typeof agentCli !== "string" || agentCli === "")
        throw new Error(`No CLI version for ${agent || "the agent"} of ${arm}`);
      return {
        side,
        arm,
        key: stageOneKey({
          side,
          arm,
          agentCli: `${agent}@${agentCli}`,
          skills,
          harness: HARNESS,
          effort: EVAL_EFFORT || "medium",
          cells: plan.filter((cell) => cell.side === side && cell.arm === arm),
        }),
      };
    }),
  );

try {
  process.stdout.write(`${JSON.stringify(await keysOf())}\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
