import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { directories } from "../lib/results.ts";

const [resultsDir, retriesDir] = process.argv.slice(2);
if (!resultsDir || !retriesDir) {
  process.stderr.write("Usage: merge-retries.ts <results> <retried results>\n");
  process.exit(1);
}

for (const arm of directories(retriesDir))
  for (const model of directories(join(retriesDir, arm))) {
    const retried = directories(join(retriesDir, arm, model)).at(-1);
    if (retried === undefined) continue;
    const from = join(retriesDir, arm, model, retried);
    const latest = directories(join(resultsDir, arm, model)).at(-1);
    if (latest === undefined) {
      mkdirSync(join(resultsDir, arm, model), { recursive: true });
      renameSync(from, join(resultsDir, arm, model, retried));
      continue;
    }
    for (const scenario of directories(from)) {
      const into = join(resultsDir, arm, model, latest, scenario);
      if (existsSync(into)) rmSync(into, { recursive: true });
      renameSync(join(from, scenario), into);
    }
  }
