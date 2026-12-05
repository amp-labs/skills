import { mergeRepetitionsIntoTheEarliestRun } from "../lib/results.ts";

const modelDirs = process.argv.slice(2);
if (modelDirs.length === 0) {
  process.stderr.write("usage: node scripts/merge-repetitions.ts <model results dir>...\n");
  process.exit(1);
}
for (const modelDir of modelDirs) mergeRepetitionsIntoTheEarliestRun(modelDir);
