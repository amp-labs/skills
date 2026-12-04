import { isAgent, modelsByAgent } from "../lib/models.ts";

const [arm] = process.argv.slice(2);
if (!arm) {
  process.stderr.write("usage: node scripts/models-of-arm.ts <arm>\n");
  process.exit(1);
}
const experiment: unknown = await import(`../experiments/${arm}.ts`);
const agent: unknown =
  typeof experiment === "object" &&
  experiment !== null &&
  "default" in experiment &&
  typeof experiment.default === "object" &&
  experiment.default !== null &&
  "agent" in experiment.default
    ? experiment.default.agent
    : undefined;
if (!isAgent(agent)) {
  process.stderr.write(`experiments/${arm}.ts does not export an arm for a known agent\n`);
  process.exit(1);
}
process.stdout.write(`${modelsByAgent[agent].join("\n")}\n`);
