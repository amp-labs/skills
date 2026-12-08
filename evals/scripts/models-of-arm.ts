const [arm] = process.argv.slice(2);
if (!arm) {
  process.stderr.write("usage: node scripts/models-of-arm.ts <arm>\n");
  process.exit(1);
}
const experiment: unknown = await import(`../journeys/experiments/${arm}.ts`);
const model: unknown =
  typeof experiment === "object" &&
  experiment !== null &&
  "default" in experiment &&
  typeof experiment.default === "object" &&
  experiment.default !== null &&
  "model" in experiment.default
    ? experiment.default.model
    : undefined;
const models = (Array.isArray(model) ? model : [model]).filter(
  (item): item is string => typeof item === "string",
);
if (models.length === 0) {
  process.stderr.write(`journeys/experiments/${arm}.ts names no models\n`);
  process.exit(1);
}
process.stdout.write(`${models.join("\n")}\n`);
